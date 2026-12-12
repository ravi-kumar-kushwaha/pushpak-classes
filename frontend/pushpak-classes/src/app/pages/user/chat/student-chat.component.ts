import { Component, OnDestroy, OnInit, ViewChild, ElementRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { ChatService } from '../../../core/services/chat.service';
import { ToastService } from '../../../core/services/toast.service';
import { ConfirmDialogService } from '../../../shared/services/confirm-dialog.service';
import { ChatConversationDto, ChatMessageDto, ChatPeerDto } from '../../../core/models/chat.models';
import { extractInitials, resolveBackendAssetUrl } from '../../../core/utils/url.utils';

@Component({
  selector: 'app-student-chat',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="container-fluid px-0 px-sm-2">
      <!-- Page Header -->
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div>
          <h2 class="fw-bold mb-0">Student Community & Study Groups</h2>
          <p class="text-muted small mb-0">Chat one-on-one with approved classmates or collaborate inside study groups</p>
        </div>
        <div class="d-flex flex-wrap gap-2">
          <button type="button" class="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1" (click)="openDirectModal()">
            <i class="bi bi-person-plus"></i> New Chat
          </button>
          <button type="button" class="btn btn-primary btn-sm d-inline-flex align-items-center gap-1" (click)="openGroupModal()">
            <i class="bi bi-people-fill"></i> New Group
          </button>
        </div>
      </div>

      <!-- Main Split Chat Workspace -->
      <div class="card border-0 shadow-sm chat-shell overflow-hidden">
        <div class="row g-0 h-100">
          <!-- Left Sidebar: Conversations -->
          <div
            class="col-12 col-md-5 col-lg-4 border-end d-flex flex-column chat-sidebar"
            [class.d-none]="activeConversation() && isMobileThreadOpen()"
            [class.d-md-flex]="true">
            <div class="p-3 border-bottom bg-light bg-opacity-50">
              <div class="input-group input-group-sm">
                <span class="input-group-text bg-white border-end-0 text-muted"><i class="bi bi-search"></i></span>
                <input
                  type="text"
                  class="form-control border-start-0"
                  placeholder="Search conversations or groups..."
                  [ngModel]="conversationFilter()"
                  (ngModelChange)="conversationFilter.set($event)" />
              </div>
            </div>

            <div class="flex-grow-1 overflow-auto conversation-scroll">
              @if (isLoadingConversations()) {
                <div class="p-4 text-center text-muted small">
                  <div class="spinner-border spinner-border-sm text-primary mb-2" role="status"></div>
                  <div>Loading conversations...</div>
                </div>
              } @else if (filteredConversations().length === 0) {
                <div class="p-4 text-center text-muted">
                  <i class="bi bi-chat-dots fs-2 d-block mb-2 opacity-50"></i>
                  <div class="fw-semibold text-dark small mb-1">No conversations yet</div>
                  <p class="small mb-3">Start a direct chat with a peer or create a study group.</p>
                  <div class="d-flex justify-content-center gap-2">
                    <button type="button" class="btn btn-sm btn-outline-primary" (click)="openDirectModal()">Find Student</button>
                    <button type="button" class="btn btn-sm btn-primary" (click)="openGroupModal()">Create Group</button>
                  </div>
                </div>
              } @else {
                @for (conv of filteredConversations(); track conv.id) {
                  <button
                    type="button"
                    class="w-100 text-start btn btn-light bg-transparent border-0 border-bottom rounded-0 px-3 py-3 conv-item d-flex align-items-center gap-3"
                    [class.conv-active]="activeConversation()?.id === conv.id"
                    (click)="selectConversation(conv)">
                    <div class="chat-avatar flex-shrink-0 overflow-hidden" [ngClass]="conv.isGroup ? 'group-avatar' : 'peer-avatar'">
                      @if (!conv.isGroup && resolveAvatar(conv.avatarUrl); as src) {
                        <img [src]="src" [alt]="conv.title" class="w-100 h-100 object-fit-cover" />
                      } @else if (conv.isGroup) {
                        <i class="bi bi-people-fill"></i>
                      } @else {
                        <span>{{ getInitials(conv.title) }}</span>
                      }
                    </div>

                    <div class="flex-grow-1 min-w-0">
                      <div class="d-flex justify-content-between align-items-center gap-2 mb-1">
                        <span class="fw-semibold text-dark text-truncate">{{ conv.title }}</span>
                        <small class="text-muted flex-shrink-0" style="font-size: 0.72rem;">
                          {{ conv.lastMessageAtUtc | date:'shortTime' }}
                        </small>
                      </div>
                      <div class="d-flex justify-content-between align-items-center gap-2">
                        <small class="text-muted text-truncate">
                          @if (conv.lastMessagePreview) {
                            @if (conv.isGroup && conv.lastMessageSenderName) {
                              <span class="fw-medium">{{ conv.lastMessageSenderName }}:</span>
                            }
                            {{ conv.lastMessagePreview }}
                          } @else {
                            <span class="fst-italic">{{ conv.isGroup ? conv.memberCount + ' members' : 'Tap to say hello' }}</span>
                          }
                        </small>
                        @if (conv.unreadCount > 0) {
                          <span class="badge rounded-pill bg-primary flex-shrink-0">{{ conv.unreadCount }}</span>
                        }
                      </div>
                    </div>
                  </button>
                }
              }
            </div>
          </div>

          <!-- Right Thread Panel -->
          <div
            class="col-12 col-md-7 col-lg-8 d-flex flex-column chat-main"
            [class.d-none]="!activeConversation() || !isMobileThreadOpen()"
            [class.d-md-flex]="true">
            @if (activeConversation(); as conv) {
              <!-- Thread Header -->
              <div class="px-3 py-2 py-sm-3 border-bottom bg-white d-flex flex-wrap justify-content-between align-items-center gap-2">
                <div class="d-flex align-items-center gap-2 min-w-0">
                  <button
                    type="button"
                    class="btn btn-sm btn-outline-secondary d-md-none flex-shrink-0"
                    aria-label="Back to conversations"
                    (click)="isMobileThreadOpen.set(false)">
                    <i class="bi bi-arrow-left"></i>
                  </button>
                  <div class="chat-avatar flex-shrink-0 overflow-hidden" [ngClass]="conv.isGroup ? 'group-avatar' : 'peer-avatar'">
                    @if (!conv.isGroup && resolveAvatar(conv.avatarUrl); as src) {
                      <img [src]="src" [alt]="conv.title" class="w-100 h-100 object-fit-cover" />
                    } @else if (conv.isGroup) {
                      <i class="bi bi-people-fill"></i>
                    } @else {
                      <span>{{ getInitials(conv.title) }}</span>
                    }
                  </div>
                  <div class="min-w-0">
                    <div class="fw-bold text-dark text-truncate">{{ conv.title }}</div>
                    <small class="text-muted d-block text-truncate">
                      @if (typingLabel()) {
                        <span class="text-primary fw-medium">{{ typingLabel() }}</span>
                      } @else if (conv.isGroup) {
                        <span>{{ conv.memberCount }} members</span>
                      } @else {
                        <span>Direct Student Chat</span>
                      }
                    </small>
                  </div>
                </div>

                @if (conv.isGroup) {
                  <div class="d-flex align-items-center gap-2 flex-shrink-0">
                    <button type="button" class="btn btn-sm btn-outline-primary" (click)="openMembersModal()">
                      <i class="bi bi-person-lines-fill me-1"></i>Members ({{ conv.memberCount }})
                    </button>
                    <button type="button" class="btn btn-sm btn-outline-danger" (click)="onLeaveGroup(conv)">
                      <i class="bi bi-box-arrow-right"></i>
                    </button>
                  </div>
                }
              </div>

              <!-- Messages Feed -->
              <div #messagesContainer class="flex-grow-1 p-3 overflow-auto chat-messages-bg d-flex flex-column gap-2">
                @if (isLoadingMessages()) {
                  <div class="m-auto text-center text-muted small">
                    <div class="spinner-border spinner-border-sm text-primary mb-2" role="status"></div>
                    <div>Loading messages...</div>
                  </div>
                } @else if (messages().length === 0) {
                  <div class="m-auto text-center text-muted p-4">
                    <i class="bi bi-chat-square-heart fs-1 d-block mb-2 text-primary opacity-50"></i>
                    <div class="fw-semibold text-dark">Start the conversation</div>
                    <small>Send your first message below to collaborate!</small>
                  </div>
                } @else {
                  @for (msg of messages(); track msg.id) {
                    <div
                      class="d-flex flex-column message-row"
                      [class.align-items-end]="isOwnMessage(msg)"
                      [class.align-items-start]="!isOwnMessage(msg)">
                      @if (!isOwnMessage(msg) && conv.isGroup) {
                        <small class="text-muted fw-semibold mb-1 px-1" style="font-size: 0.72rem;">
                          {{ msg.senderName }}
                        </small>
                      }
                      <div class="message-bubble px-3 py-2 shadow-xs" [ngClass]="isOwnMessage(msg) ? 'bubble-own' : 'bubble-peer'">
                        <div class="text-break" style="white-space: pre-wrap;">{{ msg.content }}</div>
                        <div class="text-end mt-1" style="font-size: 0.68rem; opacity: 0.75;">
                          {{ msg.sentAtUtc | date:'shortTime' }}
                        </div>
                      </div>
                    </div>
                  }
                }
              </div>

              <!-- Message Composer -->
              <form class="p-2 p-sm-3 border-top bg-white d-flex align-items-end gap-2" (ngSubmit)="onSendMessage()">
                <textarea
                  rows="1"
                  maxlength="2000"
                  class="form-control flex-grow-1"
                  placeholder="Write a message..."
                  [ngModel]="draftMessage()"
                  (ngModelChange)="onDraftChange($event)"
                  (keydown)="onComposerKeydown($event)"
                  name="draftMessage"></textarea>
                <button
                  type="submit"
                  class="btn btn-primary px-3 d-inline-flex align-items-center gap-1 flex-shrink-0"
                  [disabled]="!draftMessage().trim() || isSending()">
                  @if (isSending()) {
                    <span class="spinner-border spinner-border-sm" role="status"></span>
                  } @else {
                    <i class="bi bi-send-fill"></i>
                    <span class="d-none d-sm-inline">Send</span>
                  }
                </button>
              </form>
            } @else {
              <!-- Empty Desktop Thread Prompt -->
              <div class="m-auto text-center p-4 text-muted">
                <div class="d-inline-flex align-items-center justify-content-center rounded-circle bg-primary bg-opacity-10 text-primary mb-3" style="width: 64px; height: 64px;">
                  <i class="bi bi-chat-dots-fill fs-2"></i>
                </div>
                <h5 class="fw-bold text-dark">Select a Chat or Study Group</h5>
                <p class="small mb-3">Choose a conversation on the left or start a new peer chat or group.</p>
                <div class="d-flex justify-content-center gap-2">
                  <button type="button" class="btn btn-outline-primary btn-sm" (click)="openDirectModal()">New Direct Chat</button>
                  <button type="button" class="btn btn-primary btn-sm" (click)="openGroupModal()">Create Study Group</button>
                </div>
              </div>
            }
          </div>
        </div>
      </div>

      <!-- Direct Chat Peer Picker Modal -->
      @if (modalMode() === 'direct') {
        <div class="chat-modal-backdrop" (click)="closeModal()">
          <div class="chat-modal card border-0 shadow-lg" (click)="$event.stopPropagation()">
            <div class="card-header bg-white d-flex justify-content-between align-items-center py-3">
              <h5 class="fw-bold mb-0">Start Direct Chat</h5>
              <button type="button" class="btn-close" aria-label="Close" (click)="closeModal()"></button>
            </div>
            <div class="card-body p-3">
              <input
                type="text"
                class="form-control form-control-sm mb-3"
                placeholder="Search approved students by name or email..."
                [ngModel]="peerSearch()"
                (ngModelChange)="onPeerSearchChange($event)" />
              <div class="peer-list overflow-auto">
                @if (isLoadingPeers()) {
                  <div class="text-center py-4 text-muted small">Loading students...</div>
                } @else if (peers().length === 0) {
                  <div class="text-center py-4 text-muted small">No approved students found.</div>
                } @else {
                  @for (peer of peers(); track peer.id) {
                    <button
                      type="button"
                      class="w-100 btn btn-light bg-transparent border-0 border-bottom rounded-0 d-flex align-items-center gap-3 py-2 px-2 text-start"
                      (click)="startDirectChat(peer)">
                      <div class="chat-avatar peer-avatar flex-shrink-0 overflow-hidden">
                        @if (resolveAvatar(peer.profileImageUrl); as src) {
                          <img [src]="src" [alt]="peer.fullName" class="w-100 h-100 object-fit-cover" />
                        } @else {
                          <span>{{ getInitials(peer.fullName) }}</span>
                        }
                      </div>
                      <div class="min-w-0 flex-grow-1">
                        <div class="fw-semibold text-dark text-truncate">{{ peer.fullName }}</div>
                        <small class="text-muted d-block text-truncate">{{ peer.email }}</small>
                      </div>
                      <i class="bi bi-chat-text text-primary"></i>
                    </button>
                  }
                }
              </div>
            </div>
          </div>
        </div>
      }

      <!-- Create Group Modal -->
      @if (modalMode() === 'group') {
        <div class="chat-modal-backdrop" (click)="closeModal()">
          <div class="chat-modal card border-0 shadow-lg" (click)="$event.stopPropagation()">
            <div class="card-header bg-white d-flex justify-content-between align-items-center py-3">
              <h5 class="fw-bold mb-0">Create Study Group</h5>
              <button type="button" class="btn-close" aria-label="Close" (click)="closeModal()"></button>
            </div>
            <div class="card-body p-3">
              <label class="form-label small fw-semibold">Group Name</label>
              <input
                type="text"
                maxlength="120"
                class="form-control mb-3"
                placeholder="e.g. UPSC Polity Prep Squad"
                [ngModel]="groupTitle()"
                (ngModelChange)="groupTitle.set($event)" />

              <label class="form-label small fw-semibold">Select Classmates ({{ selectedPeerIds().length }} selected)</label>
              <input
                type="text"
                class="form-control form-control-sm mb-2"
                placeholder="Search students..."
                [ngModel]="peerSearch()"
                (ngModelChange)="onPeerSearchChange($event)" />

              <div class="peer-list overflow-auto border rounded mb-3">
                @for (peer of peers(); track peer.id) {
                  <label class="d-flex align-items-center gap-2 p-2 border-bottom mb-0 cursor-pointer">
                    <input
                      type="checkbox"
                      class="form-check-input mt-0"
                      [checked]="selectedPeerIds().includes(peer.id)"
                      (change)="togglePeerSelection(peer.id)" />
                    <div class="min-w-0 flex-grow-1">
                      <div class="fw-semibold small text-truncate">{{ peer.fullName }}</div>
                      <small class="text-muted d-block text-truncate">{{ peer.email }}</small>
                    </div>
                  </label>
                }
              </div>

              <div class="d-flex justify-content-end gap-2">
                <button type="button" class="btn btn-outline-secondary btn-sm" (click)="closeModal()">Cancel</button>
                <button
                  type="button"
                  class="btn btn-primary btn-sm"
                  [disabled]="!groupTitle().trim() || selectedPeerIds().length === 0 || isSubmittingModal()"
                  (click)="submitCreateGroup()">
                  {{ isSubmittingModal() ? 'Creating...' : 'Create Group' }}
                </button>
              </div>
            </div>
          </div>
        </div>
      }

      <!-- Group Members & Add Members Modal -->
      @if (modalMode() === 'members' && activeConversation(); as conv) {
        <div class="chat-modal-backdrop" (click)="closeModal()">
          <div class="chat-modal card border-0 shadow-lg" (click)="$event.stopPropagation()">
            <div class="card-header bg-white d-flex justify-content-between align-items-center py-3">
              <h5 class="fw-bold mb-0">{{ conv.title }} Members</h5>
              <button type="button" class="btn-close" aria-label="Close" (click)="closeModal()"></button>
            </div>
            <div class="card-body p-3">
              <div class="small fw-semibold text-uppercase text-muted mb-2">Current Members ({{ conv.members.length }})</div>
              <div class="peer-list overflow-auto border rounded mb-3" style="max-height: 170px;">
                @for (m of conv.members; track m.userId) {
                  <div class="d-flex align-items-center justify-content-between gap-2 p-2 border-bottom">
                    <div class="min-w-0">
                      <div class="fw-semibold small text-truncate">{{ m.fullName }}</div>
                      <small class="text-muted text-truncate d-block">{{ m.email }}</small>
                    </div>
                    @if (m.isAdmin) {
                      <span class="badge bg-primary-subtle text-primary">Group Admin</span>
                    }
                  </div>
                }
              </div>

              <div class="small fw-semibold text-uppercase text-muted mb-2">Add More Students</div>
              <div class="peer-list overflow-auto border rounded mb-3" style="max-height: 150px;">
                @for (peer of nonMemberPeers(); track peer.id) {
                  <label class="d-flex align-items-center gap-2 p-2 border-bottom mb-0 cursor-pointer">
                    <input
                      type="checkbox"
                      class="form-check-input mt-0"
                      [checked]="selectedPeerIds().includes(peer.id)"
                      (change)="togglePeerSelection(peer.id)" />
                    <span class="small fw-medium text-truncate">{{ peer.fullName }}</span>
                  </label>
                } @empty {
                  <div class="p-3 text-center text-muted small">All approved students are already in this group.</div>
                }
              </div>

              <div class="d-flex justify-content-end gap-2">
                <button type="button" class="btn btn-outline-secondary btn-sm" (click)="closeModal()">Close</button>
                @if (selectedPeerIds().length > 0) {
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    [disabled]="isSubmittingModal()"
                    (click)="submitAddMembers(conv.id)">
                    {{ isSubmittingModal() ? 'Adding...' : 'Add Selected (' + selectedPeerIds().length + ')' }}
                  </button>
                }
              </div>
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    .chat-shell {
      height: calc(100vh - 175px);
      min-height: 480px;
    }
    .chat-sidebar, .chat-main {
      height: 100%;
    }
    .chat-avatar {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      font-size: 0.85rem;
    }
    .peer-avatar {
      background: linear-gradient(135deg, #4f46e5, #6366f1);
      color: #fff;
    }
    .group-avatar {
      background: linear-gradient(135deg, #0f766e, #10b981);
      color: #fff;
    }
    .conv-active {
      background-color: rgba(79, 70, 229, 0.08) !important;
      border-left: 3px solid #4f46e5 !important;
    }
    .chat-messages-bg {
      background: linear-gradient(180deg, #f8fafc 0%, #f1f5f9 100%);
    }
    .message-bubble {
      max-width: 78%;
      border-radius: 1rem;
      font-size: 0.92rem;
    }
    .bubble-own {
      background: linear-gradient(135deg, #4f46e5, #4338ca);
      color: #ffffff;
      border-bottom-right-radius: 0.25rem;
    }
    .bubble-peer {
      background-color: #ffffff;
      color: #0f172a;
      border: 1px solid #e2e8f0;
      border-bottom-left-radius: 0.25rem;
    }
    .chat-modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.5);
      backdrop-filter: blur(2px);
      z-index: 1060;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 1rem;
    }
    .chat-modal {
      width: 100%;
      max-width: 460px;
      max-height: 90vh;
    }
    .peer-list {
      max-height: 260px;
    }
    .cursor-pointer {
      cursor: pointer;
    }
    @media (max-width: 767.98px) {
      .chat-shell {
        height: calc(100dvh - 220px);
        min-height: 380px;
      }
      .message-bubble {
        max-width: 88%;
      }
    }
  `]
})
export class StudentChatComponent implements OnInit, OnDestroy {
  private chatService = inject(ChatService);
  private authService = inject(AuthService);
  private toastService = inject(ToastService);
  private confirmService = inject(ConfirmDialogService);

  @ViewChild('messagesContainer') private messagesContainer?: ElementRef<HTMLDivElement>;

  conversations = signal<ChatConversationDto[]>([]);
  activeConversation = signal<ChatConversationDto | null>(null);
  messages = signal<ChatMessageDto[]>([]);
  peers = signal<ChatPeerDto[]>([]);

  isLoadingConversations = signal(true);
  isLoadingMessages = signal(false);
  isLoadingPeers = signal(false);
  isSending = signal(false);
  isSubmittingModal = signal(false);

  isMobileThreadOpen = signal(false);
  modalMode = signal<'none' | 'direct' | 'group' | 'members'>('none');

  conversationFilter = signal('');
  peerSearch = signal('');
  groupTitle = signal('');
  selectedPeerIds = signal<string[]>([]);
  draftMessage = signal('');
  typingLabel = signal<string | null>(null);

  filteredConversations = computed(() => {
    const term = this.conversationFilter().trim().toLowerCase();
    if (!term) return this.conversations();
    return this.conversations().filter(c =>
      c.title.toLowerCase().includes(term) ||
      (c.lastMessagePreview || '').toLowerCase().includes(term)
    );
  });

  nonMemberPeers = computed(() => {
    const conv = this.activeConversation();
    if (!conv) return this.peers();
    const existing = new Set(conv.members.map(m => m.userId));
    return this.peers().filter(p => !existing.has(p.id));
  });

  private subs: Subscription[] = [];
  private typingTimeout: any = null;
  private lastTypingSentAt = 0;
  private fallbackPollTimer: any = null;

  ngOnInit(): void {
    this.loadConversations();
    this.chatService.connectRealtime();

    this.subs.push(
      this.chatService.messageReceived$.subscribe(msg => this.handleIncomingMessage(msg)),
      this.chatService.conversationUpdated$.subscribe(() => this.loadConversations(false)),
      this.chatService.typingReceived$.subscribe(evt => {
        if (evt.conversationId === this.activeConversation()?.id && evt.userId !== this.authService.currentUser()?.id) {
          this.typingLabel.set(`${evt.userName} is typing...`);
          clearTimeout(this.typingTimeout);
          this.typingTimeout = setTimeout(() => this.typingLabel.set(null), 2500);
        }
      })
    );

    this.fallbackPollTimer = setInterval(() => {
      if (this.chatService.connectionState() !== 'connected') {
        this.loadConversations(false);
        const active = this.activeConversation();
        if (active) {
          this.loadMessages(active.id, false);
        }
      }
    }, 10000);
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
    clearTimeout(this.typingTimeout);
    clearInterval(this.fallbackPollTimer);
    this.chatService.disconnectRealtime();
  }

  loadConversations(showLoader: boolean = true): void {
    if (showLoader) this.isLoadingConversations.set(true);
    this.chatService.getConversations().subscribe({
      next: (list) => {
        this.conversations.set(list);
        this.isLoadingConversations.set(false);
        const cur = this.activeConversation();
        if (cur) {
          const refreshed = list.find(c => c.id === cur.id);
          if (refreshed) this.activeConversation.set(refreshed);
        }
      },
      error: () => {
        this.isLoadingConversations.set(false);
      }
    });
  }

  selectConversation(conv: ChatConversationDto): void {
    this.activeConversation.set({ ...conv, unreadCount: 0 });
    this.isMobileThreadOpen.set(true);
    this.typingLabel.set(null);
    this.conversations.update(list => list.map(c => c.id === conv.id ? { ...c, unreadCount: 0 } : c));
    this.chatService.joinConversation(conv.id);
    this.loadMessages(conv.id, true);
  }

  loadMessages(conversationId: string, showLoader: boolean = true): void {
    if (showLoader) this.isLoadingMessages.set(true);
    this.chatService.getMessages(conversationId).subscribe({
      next: (msgs) => {
        this.messages.set(msgs);
        this.isLoadingMessages.set(false);
        this.scrollToBottomSoon();
      },
      error: () => {
        this.isLoadingMessages.set(false);
        this.toastService.showError('Unable to load messages.', 'Chat Error');
      }
    });
  }

  onDraftChange(val: string): void {
    this.draftMessage.set(val);
    const conv = this.activeConversation();
    if (conv && val.trim() && Date.now() - this.lastTypingSentAt > 1800) {
      this.lastTypingSentAt = Date.now();
      this.chatService.sendTyping(conv.id);
    }
  }

  onComposerKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.onSendMessage();
    }
  }

  onSendMessage(): void {
    const conv = this.activeConversation();
    const content = this.draftMessage().trim();
    if (!conv || !content || this.isSending()) return;

    this.isSending.set(true);
    this.chatService.sendMessage(conv.id, content).subscribe({
      next: (sent) => {
        this.isSending.set(false);
        this.draftMessage.set('');
        this.handleIncomingMessage(sent);
      },
      error: (err) => {
        this.isSending.set(false);
        this.toastService.showError(err.error?.detail || err.error?.message || 'Unable to send message.', 'Error');
      }
    });
  }

  private handleIncomingMessage(msg: ChatMessageDto): void {
    const active = this.activeConversation();
    if (active && msg.conversationId === active.id) {
      if (!this.messages().some(m => m.id === msg.id)) {
        this.messages.update(list => [...list, msg]);
        this.scrollToBottomSoon();
      }
      if (msg.senderId !== this.authService.currentUser()?.id) {
        this.chatService.markRead(active.id).subscribe({ error: () => {} });
      }
    }

    this.conversations.update(list => {
      const idx = list.findIndex(c => c.id === msg.conversationId);
      if (idx === -1) {
        this.loadConversations(false);
        return list;
      }
      const existing = list[idx];
      const isCurrentOpen = active?.id === msg.conversationId;
      const isSelf = msg.senderId === this.authService.currentUser()?.id;
      const updated: ChatConversationDto = {
        ...existing,
        lastMessagePreview: msg.content,
        lastMessageSenderName: msg.senderName,
        lastMessageAtUtc: msg.sentAtUtc,
        unreadCount: isCurrentOpen || isSelf ? 0 : existing.unreadCount + 1
      };
      return [updated, ...list.filter(c => c.id !== msg.conversationId)];
    });
  }

  openDirectModal(): void {
    this.peerSearch.set('');
    this.modalMode.set('direct');
    this.loadPeers();
  }

  openGroupModal(): void {
    this.peerSearch.set('');
    this.groupTitle.set('');
    this.selectedPeerIds.set([]);
    this.modalMode.set('group');
    this.loadPeers();
  }

  openMembersModal(): void {
    this.selectedPeerIds.set([]);
    this.peerSearch.set('');
    this.modalMode.set('members');
    this.loadPeers();
  }

  closeModal(): void {
    this.modalMode.set('none');
  }

  onPeerSearchChange(val: string): void {
    this.peerSearch.set(val);
    this.loadPeers();
  }

  private loadPeers(): void {
    this.isLoadingPeers.set(true);
    this.chatService.getPeers(this.peerSearch()).subscribe({
      next: (res) => {
        this.peers.set(res);
        this.isLoadingPeers.set(false);
      },
      error: () => this.isLoadingPeers.set(false)
    });
  }

  startDirectChat(peer: ChatPeerDto): void {
    this.chatService.getOrCreateDirect(peer.id).subscribe({
      next: (conv) => {
        this.closeModal();
        this.upsertConversation(conv);
        this.selectConversation(conv);
      },
      error: (err) => {
        this.toastService.showError(err.error?.detail || err.error?.message || 'Unable to start chat.', 'Error');
      }
    });
  }

  togglePeerSelection(peerId: string): void {
    this.selectedPeerIds.update(ids =>
      ids.includes(peerId) ? ids.filter(id => id !== peerId) : [...ids, peerId]
    );
  }

  submitCreateGroup(): void {
    const title = this.groupTitle().trim();
    const memberIds = this.selectedPeerIds();
    if (!title || memberIds.length === 0 || this.isSubmittingModal()) return;

    this.isSubmittingModal.set(true);
    this.chatService.createGroup({ title, memberIds }).subscribe({
      next: (conv) => {
        this.isSubmittingModal.set(false);
        this.closeModal();
        this.upsertConversation(conv);
        this.selectConversation(conv);
        this.toastService.showSuccess(`Study group "${conv.title}" created!`, 'Group Created');
      },
      error: (err) => {
        this.isSubmittingModal.set(false);
        this.toastService.showError(err.error?.detail || err.error?.message || 'Unable to create group.', 'Error');
      }
    });
  }

  submitAddMembers(conversationId: string): void {
    const userIds = this.selectedPeerIds();
    if (userIds.length === 0 || this.isSubmittingModal()) return;

    this.isSubmittingModal.set(true);
    this.chatService.addGroupMembers(conversationId, userIds).subscribe({
      next: (updated) => {
        this.isSubmittingModal.set(false);
        this.selectedPeerIds.set([]);
        this.upsertConversation(updated);
        this.activeConversation.set(updated);
        this.toastService.showSuccess('New members added to group!', 'Updated');
      },
      error: (err) => {
        this.isSubmittingModal.set(false);
        this.toastService.showError(err.error?.detail || err.error?.message || 'Unable to add members.', 'Error');
      }
    });
  }

  async onLeaveGroup(conv: ChatConversationDto): Promise<void> {
    const confirmed = await this.confirmService.confirm({
      title: 'Leave Study Group',
      message: `Are you sure you want to leave "${conv.title}"?`,
      confirmText: 'Leave Group',
      cancelText: 'Stay'
    });
    if (!confirmed) return;

    this.chatService.leaveGroup(conv.id).subscribe({
      next: () => {
        this.conversations.update(list => list.filter(c => c.id !== conv.id));
        if (this.activeConversation()?.id === conv.id) {
          this.activeConversation.set(null);
          this.messages.set([]);
          this.isMobileThreadOpen.set(false);
        }
        this.toastService.showSuccess(`You left "${conv.title}".`, 'Left Group');
      },
      error: (err) => {
        this.toastService.showError(err.error?.detail || err.error?.message || 'Unable to leave group.', 'Error');
      }
    });
  }

  private upsertConversation(conv: ChatConversationDto): void {
    this.conversations.update(list => [conv, ...list.filter(c => c.id !== conv.id)]);
  }

  isOwnMessage(msg: ChatMessageDto): boolean {
    return msg.senderId === this.authService.currentUser()?.id;
  }

  resolveAvatar(url: string | null | undefined): string | null {
    return resolveBackendAssetUrl(url);
  }

  getInitials(name: string): string {
    return extractInitials(name, 'S');
  }

  private scrollToBottomSoon(): void {
    setTimeout(() => {
      const el = this.messagesContainer?.nativeElement;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    }, 30);
  }
}
