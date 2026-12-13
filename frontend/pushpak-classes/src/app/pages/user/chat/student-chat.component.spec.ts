import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { HttpEventType, HttpResponse } from '@angular/common/http';
import { of, Subject } from 'rxjs';
import { StudentChatComponent } from './student-chat.component';
import { ChatService } from '../../../core/services/chat.service';
import { AuthService } from '../../../core/services/auth.service';
import { ProfileService } from '../../../core/services/profile.service';
import { ToastService } from '../../../core/services/toast.service';
import { ConfirmDialogService } from '../../../shared/services/confirm-dialog.service';
import { ChatConversationDto, ChatMessageDto, ChatPeerDto } from '../../../core/models/chat.models';

describe('StudentChatComponent', () => {
  let component: StudentChatComponent;
  let fixture: ComponentFixture<StudentChatComponent>;
  let authServiceMock: {
    currentUser: ReturnType<typeof signal<any>>;
    updateCurrentUser: ReturnType<typeof vi.fn>;
  };
  let profileServiceMock: {
    uploadPhoto: ReturnType<typeof vi.fn>;
    deletePhoto: ReturnType<typeof vi.fn>;
  };
  let chatServiceMock: {
    connectionState: ReturnType<typeof signal>;
    messageReceived$: ReturnType<Subject<ChatMessageDto>['asObservable']>;
    messageUpdated$: ReturnType<Subject<ChatMessageDto>['asObservable']>;
    conversationUpdated$: ReturnType<Subject<{ conversationId: string }>['asObservable']>;
    conversationRead$: ReturnType<Subject<any>['asObservable']>;
    typingReceived$: ReturnType<Subject<any>['asObservable']>;
    presenceChanged$: ReturnType<Subject<any>['asObservable']>;
    getConversations: ReturnType<typeof vi.fn>;
    getPeers: ReturnType<typeof vi.fn>;
    getOrCreateDirect: ReturnType<typeof vi.fn>;
    createGroup: ReturnType<typeof vi.fn>;
    updateGroupTitle: ReturnType<typeof vi.fn>;
    getMessages: ReturnType<typeof vi.fn>;
    sendMessage: ReturnType<typeof vi.fn>;
    sendAttachments: ReturnType<typeof vi.fn>;
    editMessage: ReturnType<typeof vi.fn>;
    deleteMessage: ReturnType<typeof vi.fn>;
    reactToMessage: ReturnType<typeof vi.fn>;
    toggleStarMessage: ReturnType<typeof vi.fn>;
    forwardMessage: ReturnType<typeof vi.fn>;
    downloadAttachment: ReturnType<typeof vi.fn>;
    uploadGroupAvatar: ReturnType<typeof vi.fn>;
    removeGroupAvatar: ReturnType<typeof vi.fn>;
    markRead: ReturnType<typeof vi.fn>;
    connectRealtime: ReturnType<typeof vi.fn>;
    disconnectRealtime: ReturnType<typeof vi.fn>;
    joinConversation: ReturnType<typeof vi.fn>;
    sendTyping: ReturnType<typeof vi.fn>;
  };

  const mockConv: ChatConversationDto = {
    id: 'conv-1',
    isGroup: true,
    title: 'UPSC Polity Group',
    memberCount: 3,
    lastMessagePreview: 'Good luck everyone!',
    lastMessageSenderName: 'Bob Verma',
    lastMessageAtUtc: new Date().toISOString(),
    unreadCount: 2,
    members: []
  };

  const mockPeer: ChatPeerDto = {
    id: 'peer-2',
    fullName: 'Bob Verma',
    email: 'bob@example.com',
    role: 'User'
  };

  beforeEach(async () => {
    const msgSub = new Subject<ChatMessageDto>();
    const msgUpdSub = new Subject<ChatMessageDto>();
    const convSub = new Subject<{ conversationId: string }>();
    const readSub = new Subject<any>();
    const typingSub = new Subject<any>();
    const presenceSub = new Subject<any>();

    chatServiceMock = {
      connectionState: signal('connected'),
      messageReceived$: msgSub.asObservable(),
      messageUpdated$: msgUpdSub.asObservable(),
      conversationUpdated$: convSub.asObservable(),
      conversationRead$: readSub.asObservable(),
      typingReceived$: typingSub.asObservable(),
      presenceChanged$: presenceSub.asObservable(),
      getConversations: vi.fn().mockReturnValue(of([mockConv])),
      getPeers: vi.fn().mockReturnValue(of([mockPeer])),
      getOrCreateDirect: vi.fn(),
      createGroup: vi.fn().mockReturnValue(of({
        ...mockConv,
        id: 'conv-new',
        title: 'CSAT Prep',
        memberCount: 2
      })),
      updateGroupTitle: vi.fn().mockReturnValue(of({
        ...mockConv,
        title: 'Renamed Study Group'
      })),
      getMessages: vi.fn().mockReturnValue(of([])),
      sendMessage: vi.fn().mockReturnValue(of({
        id: 'msg-1',
        conversationId: 'conv-1',
        senderId: 'user-1',
        senderName: 'Alice',
        content: 'Hello team!',
        sentAtUtc: new Date().toISOString()
      })),
      sendAttachments: vi.fn(),
      editMessage: vi.fn().mockReturnValue(of({
        id: 'msg-1',
        conversationId: 'conv-1',
        senderId: 'user-1',
        senderName: 'Alice',
        content: 'Updated hello!',
        isEdited: true,
        sentAtUtc: new Date().toISOString()
      })),
      deleteMessage: vi.fn().mockReturnValue(of({
        id: 'msg-1',
        conversationId: 'conv-1',
        senderId: 'user-1',
        senderName: 'Alice',
        content: '',
        isDeleted: true,
        sentAtUtc: new Date().toISOString()
      })),
      reactToMessage: vi.fn().mockReturnValue(of({
        id: 'msg-1',
        conversationId: 'conv-1',
        senderId: 'user-1',
        senderName: 'Alice',
        content: 'Hello team!',
        sentAtUtc: new Date().toISOString(),
        reactions: [{ userId: 'user-1', userName: 'Alice', emoji: '👍' }]
      })),
      toggleStarMessage: vi.fn().mockReturnValue(of({ messageId: 'msg-1', isStarred: true })),
      forwardMessage: vi.fn().mockReturnValue(of([{
        id: 'msg-fwd',
        conversationId: 'conv-1',
        senderId: 'user-1',
        senderName: 'Alice',
        content: 'Hello team!',
        isForwarded: true,
        sentAtUtc: new Date().toISOString()
      }])),
      downloadAttachment: vi.fn().mockReturnValue(of(new Blob(['img'], { type: 'image/png' }))),
      uploadGroupAvatar: vi.fn().mockReturnValue(of({
        ...mockConv,
        avatarUrl: '/api/chat/conversations/conv-1/avatar?v=123'
      })),
      removeGroupAvatar: vi.fn().mockReturnValue(of({
        ...mockConv,
        avatarUrl: undefined
      })),
      markRead: vi.fn().mockReturnValue(of(void 0)),
      connectRealtime: vi.fn().mockResolvedValue(undefined),
      disconnectRealtime: vi.fn().mockResolvedValue(undefined),
      joinConversation: vi.fn().mockResolvedValue(undefined),
      sendTyping: vi.fn().mockResolvedValue(undefined)
    };

    const currentUserSignal = signal<any>({ id: 'user-1', fullName: 'Alice', role: 'User', profileImageUrl: null });
    authServiceMock = {
      currentUser: currentUserSignal,
      updateCurrentUser: vi.fn((partial: Record<string, unknown>) => {
        currentUserSignal.update(u => u ? { ...u, ...partial } : u);
      })
    };

    profileServiceMock = {
      uploadPhoto: vi.fn().mockReturnValue(of({ profileImageUrl: '/api/me/photo/user-1?v=99', message: 'Updated' })),
      deletePhoto: vi.fn().mockReturnValue(of({ message: 'Removed' }))
    };

    await TestBed.configureTestingModule({
      imports: [StudentChatComponent],
      providers: [
        { provide: ChatService, useValue: chatServiceMock },
        { provide: AuthService, useValue: authServiceMock },
        { provide: ProfileService, useValue: profileServiceMock },
        { provide: ToastService, useValue: { showSuccess: vi.fn(), showError: vi.fn() } },
        { provide: ConfirmDialogService, useValue: { confirm: vi.fn().mockResolvedValue(true) } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(StudentChatComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('loads and displays conversations with unread badges', () => {
    const text = fixture.nativeElement.textContent || '';
    expect(text).toContain('UPSC Polity Group');
    expect(text).toContain('Good luck everyone!');
  });

  it('selects a conversation, loads messages, and sends a new message', () => {
    component.selectConversation(mockConv);
    fixture.detectChanges();

    expect(chatServiceMock.getMessages).toHaveBeenCalledWith('conv-1');

    component.draftMessage.set('Hello team!');
    component.onSendMessage();
    fixture.detectChanges();

    expect(chatServiceMock.sendMessage).toHaveBeenCalledWith('conv-1', 'Hello team!', null);
    expect(component.messages().some(m => m.content === 'Hello team!')).toBe(true);
  });

  it('creates a new study group with selected peers', () => {
    component.openGroupModal();
    component.groupTitle.set('CSAT Prep');
    component.togglePeerSelection('peer-2');
    component.submitCreateGroup();
    fixture.detectChanges();

    expect(chatServiceMock.createGroup).toHaveBeenCalledWith({
      title: 'CSAT Prep',
      memberIds: ['peer-2']
    });
    expect(component.activeConversation()?.title).toBe('CSAT Prep');
  });

  it('uploads staged folder or files via ChatService.sendAttachments and displays attachment card', () => {
    const folderMsg: ChatMessageDto = {
      id: 'msg-folder',
      conversationId: 'conv-1',
      senderId: 'user-1',
      senderName: 'Alice',
      content: 'Polity Notes Folder',
      sentAtUtc: new Date().toISOString(),
      attachments: [
        { id: 'att-1', fileName: 'Polity.zip', contentType: 'application/zip', sizeBytes: 4096, kind: 'FolderArchive', itemCount: 4 }
      ]
    };
    chatServiceMock.sendAttachments.mockReturnValue(of(new HttpResponse({ body: folderMsg })));

    component.selectConversation(mockConv);
    const fakeFile = new File(['hello'], 'ch1.txt', { type: 'text/plain' });
    component.stagedFiles.set([fakeFile]);
    component.stagedRelativePaths.set(['Polity/ch1.txt']);
    component.stagedAsFolder.set(true);
    component.stagedFolderName.set('Polity');
    component.draftMessage.set('Polity Notes Folder');
    component.onSendMessage();
    fixture.detectChanges();

    expect(chatServiceMock.sendAttachments).toHaveBeenCalledWith(
      'conv-1',
      [fakeFile],
      ['Polity/ch1.txt'],
      'Polity Notes Folder',
      true,
      'Polity',
      null
    );
    expect(fixture.nativeElement.textContent).toContain('Polity.zip');
    expect(fixture.nativeElement.textContent).toContain('4 files');
  });

  it('updates own profile picture from chat and syncs AuthService.updateCurrentUser', () => {
    const avatarFile = new File(['png-bytes'], 'me.png', { type: 'image/png' });
    const fakeInput = { files: [avatarFile], value: 'me.png' } as unknown as HTMLInputElement;

    component.onMyAvatarSelected({ target: fakeInput } as unknown as Event);
    fixture.detectChanges();

    expect(profileServiceMock.uploadPhoto).toHaveBeenCalledWith(avatarFile);
    expect(authServiceMock.updateCurrentUser).toHaveBeenCalledWith({
      profileImageUrl: '/api/me/photo/user-1?v=99'
    });
    expect(authServiceMock.currentUser()?.profileImageUrl).toBe('/api/me/photo/user-1?v=99');
  });

  it('uploads and updates group profile picture for the active group conversation', () => {
    component.selectConversation(mockConv);
    const groupFile = new File(['png-bytes'], 'group.png', { type: 'image/png' });
    const fakeInput = { files: [groupFile], value: 'group.png' } as unknown as HTMLInputElement;

    component.onGroupAvatarSelected({ target: fakeInput } as unknown as Event, mockConv);
    fixture.detectChanges();

    expect(chatServiceMock.uploadGroupAvatar).toHaveBeenCalledWith('conv-1', groupFile);
    expect(component.activeConversation()?.avatarUrl).toBe('/api/chat/conversations/conv-1/avatar?v=123');
    expect(component.conversations().find(c => c.id === 'conv-1')?.avatarUrl).toBe('/api/chat/conversations/conv-1/avatar?v=123');
  });

  it('supports WhatsApp reply, reaction, star, edit, and forward actions', () => {
    const baseMsg: ChatMessageDto = {
      id: 'msg-1',
      conversationId: 'conv-1',
      senderId: 'user-1',
      senderName: 'Alice',
      content: 'Hello team!',
      sentAtUtc: new Date().toISOString()
    };
    chatServiceMock.getMessages.mockReturnValue(of([baseMsg]));
    component.selectConversation(mockConv);
    fixture.detectChanges();

    // Reply passes replyToMessageId
    component.startReply(baseMsg);
    component.draftMessage.set('Replying here');
    component.onSendMessage();
    expect(chatServiceMock.sendMessage).toHaveBeenCalledWith('conv-1', 'Replying here', 'msg-1');

    // React updates reactions array
    component.onReactToMessage(baseMsg, '👍');
    expect(chatServiceMock.reactToMessage).toHaveBeenCalledWith('msg-1', '👍');
    expect(component.messages().find(m => m.id === 'msg-1')?.reactions?.[0]?.emoji).toBe('👍');

    // Star toggles star flag
    component.onToggleStar(baseMsg);
    expect(chatServiceMock.toggleStarMessage).toHaveBeenCalledWith('msg-1');
    expect(component.messages().find(m => m.id === 'msg-1')?.isStarred).toBe(true);

    // Edit updates content
    component.startEdit(baseMsg);
    component.draftMessage.set('Updated hello!');
    component.onSendMessage();
    expect(chatServiceMock.editMessage).toHaveBeenCalledWith('msg-1', 'Updated hello!');
    expect(component.messages().find(m => m.id === 'msg-1')?.content).toBe('Updated hello!');

    // Forward sends to selected conversations
    component.openForwardModal(baseMsg);
    component.toggleForwardTarget('conv-1');
    component.submitForward();
    expect(chatServiceMock.forwardMessage).toHaveBeenCalledWith('msg-1', ['conv-1']);
  });
});
