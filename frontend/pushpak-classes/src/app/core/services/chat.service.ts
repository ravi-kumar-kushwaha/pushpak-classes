import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpEvent, HttpParams } from '@angular/common/http';
import { Observable, Subject } from 'rxjs';
import * as signalR from '@microsoft/signalr';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';
import {
  ChatConversationDto,
  ChatMessageDto,
  ChatPeerDto,
  ConversationReadEventDto,
  CreateGroupChatRequestDto,
  PresenceEventDto,
  TypingEventDto
} from '../models/chat.models';

export type ChatConnectionState = 'disconnected' | 'connecting' | 'connected';

@Injectable({
  providedIn: 'root'
})
export class ChatService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private apiUrl = `${environment.apiUrl}/chat`;

  private hubConnection: signalR.HubConnection | null = null;
  connectionState = signal<ChatConnectionState>('disconnected');

  private messageReceivedSubject = new Subject<ChatMessageDto>();
  private messageUpdatedSubject = new Subject<ChatMessageDto>();
  private conversationUpdatedSubject = new Subject<{ conversationId: string }>();
  private conversationReadSubject = new Subject<ConversationReadEventDto>();
  private typingReceivedSubject = new Subject<TypingEventDto>();
  private presenceChangedSubject = new Subject<PresenceEventDto>();

  messageReceived$ = this.messageReceivedSubject.asObservable();
  messageUpdated$ = this.messageUpdatedSubject.asObservable();
  conversationUpdated$ = this.conversationUpdatedSubject.asObservable();
  conversationRead$ = this.conversationReadSubject.asObservable();
  typingReceived$ = this.typingReceivedSubject.asObservable();
  presenceChanged$ = this.presenceChangedSubject.asObservable();

  getPeers(search?: string): Observable<ChatPeerDto[]> {
    let params = new HttpParams();
    if (search && search.trim()) {
      params = params.set('search', search.trim());
    }
    return this.http.get<ChatPeerDto[]>(`${this.apiUrl}/peers`, { params });
  }

  getConversations(): Observable<ChatConversationDto[]> {
    return this.http.get<ChatConversationDto[]>(`${this.apiUrl}/conversations`);
  }

  getOrCreateDirect(targetUserId: string): Observable<ChatConversationDto> {
    return this.http.post<ChatConversationDto>(`${this.apiUrl}/direct`, { targetUserId });
  }

  createGroup(request: CreateGroupChatRequestDto): Observable<ChatConversationDto> {
    return this.http.post<ChatConversationDto>(`${this.apiUrl}/groups`, request);
  }

  updateGroupTitle(conversationId: string, title: string): Observable<ChatConversationDto> {
    return this.http.put<ChatConversationDto>(`${this.apiUrl}/conversations/${conversationId}/title`, { title });
  }

  addGroupMembers(conversationId: string, userIds: string[]): Observable<ChatConversationDto> {
    return this.http.post<ChatConversationDto>(`${this.apiUrl}/conversations/${conversationId}/members`, { userIds });
  }

  uploadGroupAvatar(conversationId: string, file: File): Observable<ChatConversationDto> {
    const formData = new FormData();
    formData.append('photo', file, file.name);
    return this.http.post<ChatConversationDto>(`${this.apiUrl}/conversations/${conversationId}/avatar`, formData);
  }

  removeGroupAvatar(conversationId: string): Observable<ChatConversationDto> {
    return this.http.delete<ChatConversationDto>(`${this.apiUrl}/conversations/${conversationId}/avatar`);
  }

  leaveGroup(conversationId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/conversations/${conversationId}/leave`);
  }

  getMessages(conversationId: string, take: number = 60, beforeUtc?: string): Observable<ChatMessageDto[]> {
    let params = new HttpParams().set('take', take.toString());
    if (beforeUtc) {
      params = params.set('beforeUtc', beforeUtc);
    }
    return this.http.get<ChatMessageDto[]>(`${this.apiUrl}/conversations/${conversationId}/messages`, { params });
  }

  sendMessage(conversationId: string, content: string, replyToMessageId?: string | null): Observable<ChatMessageDto> {
    return this.http.post<ChatMessageDto>(`${this.apiUrl}/conversations/${conversationId}/messages`, {
      content,
      replyToMessageId: replyToMessageId || null
    });
  }

  sendAttachments(
    conversationId: string,
    files: File[],
    relativePaths: string[],
    caption?: string,
    asFolderArchive: boolean = false,
    folderName?: string,
    replyToMessageId?: string | null
  ): Observable<HttpEvent<ChatMessageDto>> {
    const formData = new FormData();
    files.forEach((f, idx) => {
      formData.append('files', f, f.name);
      formData.append('relativePaths', relativePaths[idx] || f.name);
    });
    if (caption && caption.trim()) {
      formData.append('caption', caption.trim());
    }
    formData.append('asFolderArchive', String(asFolderArchive));
    if (folderName) {
      formData.append('folderName', folderName);
    }
    if (replyToMessageId) {
      formData.append('replyToMessageId', replyToMessageId);
    }

    return this.http.post<ChatMessageDto>(`${this.apiUrl}/conversations/${conversationId}/attachments`, formData, {
      reportProgress: true,
      observe: 'events'
    });
  }

  editMessage(messageId: string, content: string): Observable<ChatMessageDto> {
    return this.http.put<ChatMessageDto>(`${this.apiUrl}/messages/${messageId}`, { content });
  }

  deleteMessage(messageId: string): Observable<ChatMessageDto> {
    return this.http.delete<ChatMessageDto>(`${this.apiUrl}/messages/${messageId}`);
  }

  reactToMessage(messageId: string, emoji: string): Observable<ChatMessageDto> {
    return this.http.post<ChatMessageDto>(`${this.apiUrl}/messages/${messageId}/react`, { emoji });
  }

  toggleStarMessage(messageId: string): Observable<{ messageId: string; isStarred: boolean }> {
    return this.http.post<{ messageId: string; isStarred: boolean }>(`${this.apiUrl}/messages/${messageId}/star`, {});
  }

  forwardMessage(messageId: string, targetConversationIds: string[]): Observable<ChatMessageDto[]> {
    return this.http.post<ChatMessageDto[]>(`${this.apiUrl}/messages/${messageId}/forward`, { targetConversationIds });
  }

  downloadAttachment(attachmentId: string): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/attachments/${attachmentId}`, {
      responseType: 'blob'
    });
  }

  markRead(conversationId: string): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/conversations/${conversationId}/read`, {});
  }

  async connectRealtime(): Promise<void> {
    if (this.hubConnection && this.hubConnection.state !== signalR.HubConnectionState.Disconnected) {
      return;
    }

    const token = this.authService.getStoredAccessToken();
    if (!token) return;

    const hubBase = environment.apiUrl.replace(/\/api\/?$/, '');
    this.connectionState.set('connecting');

    const connection = new signalR.HubConnectionBuilder()
      .withUrl(`${hubBase}/hubs/chat`, {
        accessTokenFactory: () => this.authService.getStoredAccessToken() || ''
      })
      .withAutomaticReconnect([0, 2000, 5000, 10000, 20000])
      .configureLogging(signalR.LogLevel.Warning)
      .build();

    connection.on('ReceiveMessage', (msg: ChatMessageDto) => {
      this.messageReceivedSubject.next(msg);
    });
    connection.on('MessageUpdated', (msg: ChatMessageDto) => {
      this.messageUpdatedSubject.next(msg);
    });
    connection.on('ConversationUpdated', (payload: { conversationId: string }) => {
      this.conversationUpdatedSubject.next(payload);
    });
    connection.on('ConversationRead', (payload: ConversationReadEventDto) => {
      this.conversationReadSubject.next(payload);
    });
    connection.on('UserTyping', (payload: TypingEventDto) => {
      this.typingReceivedSubject.next(payload);
    });
    connection.on('PresenceChanged', (payload: PresenceEventDto) => {
      this.presenceChangedSubject.next(payload);
    });

    connection.onreconnecting(() => this.connectionState.set('connecting'));
    connection.onreconnected(() => this.connectionState.set('connected'));
    connection.onclose(() => this.connectionState.set('disconnected'));

    this.hubConnection = connection;

    try {
      await connection.start();
      this.connectionState.set('connected');
    } catch {
      this.connectionState.set('disconnected');
    }
  }

  async joinConversation(conversationId: string): Promise<void> {
    if (this.hubConnection?.state === signalR.HubConnectionState.Connected) {
      try {
        await this.hubConnection.invoke('JoinConversation', conversationId);
      } catch { }
    }
  }

  async sendTyping(conversationId: string): Promise<void> {
    if (this.hubConnection?.state === signalR.HubConnectionState.Connected) {
      try {
        await this.hubConnection.invoke('SendTyping', conversationId);
      } catch { }
    }
  }

  async disconnectRealtime(): Promise<void> {
    if (this.hubConnection) {
      try {
        await this.hubConnection.stop();
      } catch { }
      this.hubConnection = null;
      this.connectionState.set('disconnected');
    }
  }
}
