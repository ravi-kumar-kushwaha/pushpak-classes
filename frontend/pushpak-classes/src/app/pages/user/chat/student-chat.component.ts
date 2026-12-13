import { Component, OnDestroy, OnInit, ViewChild, ElementRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpEventType } from '@angular/common/http';
import { Subscription } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { ChatService } from '../../../core/services/chat.service';
import { ProfileService } from '../../../core/services/profile.service';
import { ToastService } from '../../../core/services/toast.service';
import { ConfirmDialogService } from '../../../shared/services/confirm-dialog.service';
import {
  ChatAttachmentDto,
  ChatConversationDto,
  ChatMessageDto,
  ChatPeerDto,
  ConversationReadEventDto,
  PresenceEventDto
} from '../../../core/models/chat.models';
import { extractInitials, resolveBackendAssetUrl } from '../../../core/utils/url.utils';

interface ReactionGroup {
  emoji: string;
  count: number;
  reactedByMe: boolean;
  usersLabel: string;
}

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
          <p class="text-muted small mb-0">Real-time peer chat, voice notes, replies, reactions, and study groups</p>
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
            <!-- Own Profile Picture & Quick Status Bar -->
            <input #myAvatarInput type="file" accept="image/png, image/jpeg, image/jpg" class="d-none" (change)="onMyAvatarSelected($event)" />
            <div class="px-3 py-2 border-bottom bg-white d-flex align-items-center justify-content-between gap-2">
              <div class="d-flex align-items-center gap-2 min-w-0">
                <div class="position-relative flex-shrink-0">
                  <div class="chat-avatar peer-avatar overflow-hidden" style="width: 36px; height: 36px;">
                    @if (resolveAvatar(authService.currentUser()?.profileImageUrl); as mySrc) {
                      <img [src]="mySrc" alt="My Photo" class="w-100 h-100 object-fit-cover" />
                    } @else {
                      <span>{{ getInitials(authService.currentUser()?.fullName || 'Student') }}</span>
                    }
                  </div>
                  @if (chatService.connectionState() === 'connected') {
                    <span class="presence-dot bg-success" title="Online"></span>
                  }
                </div>
                <div class="min-w-0">
                  <div class="fw-semibold small text-dark text-truncate">{{ authService.currentUser()?.fullName }}</div>
                  <div class="text-muted d-flex align-items-center gap-1" style="font-size: 0.72rem;">
                    @if (chatService.connectionState() === 'connected') {
                      <span class="text-success fw-medium">Online</span>
                    } @else {
                      <span>Connecting...</span>
                    }
                  </div>
                </div>
              </div>
              <div class="d-flex align-items-center gap-1 flex-shrink-0">
                <button
                  type="button"
                  class="btn btn-outline-primary btn-sm py-1 px-2"
                  title="Change my profile picture"
                  [disabled]="isUpdatingMyAvatar()"
                  (click)="myAvatarInput.click()">
                  @if (isUpdatingMyAvatar()) {
                    <span class="spinner-border spinner-border-sm"></span>
                  } @else {
                    <i class="bi bi-camera-fill"></i>
                  }
                </button>
                @if (authService.currentUser()?.profileImageUrl) {
                  <button
                    type="button"
                    class="btn btn-outline-danger btn-sm py-1 px-2"
                    title="Remove my profile picture"
                    [disabled]="isUpdatingMyAvatar()"
                    (click)="onRemoveMyAvatar()">
                    <i class="bi bi-trash3"></i>
                  </button>
                }
              </div>
            </div>

            <div class="p-2 p-sm-3 border-bottom bg-light bg-opacity-50">
              <div class="input-group input-group-sm">
                <span class="input-group-text bg-white border-end-0 text-muted"><i class="bi bi-search"></i></span>
                <input
                  type="text"
                  class="form-control border-start-0"
                  placeholder="Search chats or groups..."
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
                    <div class="position-relative flex-shrink-0">
                      <div class="chat-avatar overflow-hidden" [ngClass]="conv.isGroup ? 'group-avatar' : 'peer-avatar'">
                        @if (resolveAvatar(conv.avatarUrl); as src) {
                          <img [src]="src" [alt]="conv.title" class="w-100 h-100 object-fit-cover" />
                        } @else if (conv.isGroup) {
                          <i class="bi bi-people-fill"></i>
                        } @else {
                          <span>{{ getInitials(conv.title) }}</span>
                        }
                      </div>
                      @if (!conv.isGroup && conv.isPeerOnline) {
                        <span class="presence-dot bg-success" title="Online"></span>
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
                          <span class="badge rounded-pill bg-success flex-shrink-0">{{ conv.unreadCount }}</span>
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
            class="col-12 col-md-7 col-lg-8 d-flex flex-column chat-main position-relative"
            [class.d-none]="!activeConversation() || !isMobileThreadOpen()"
            [class.d-md-flex]="true">
            @if (activeConversation(); as conv) {
              <!-- Thread Header -->
              <div class="px-3 py-2 border-bottom bg-white d-flex flex-wrap justify-content-between align-items-center gap-2">
                <div class="d-flex align-items-center gap-2 min-w-0">
                  <button
                    type="button"
                    class="btn btn-sm btn-outline-secondary d-md-none flex-shrink-0"
                    aria-label="Back to conversations"
                    (click)="isMobileThreadOpen.set(false)">
                    <i class="bi bi-arrow-left"></i>
                  </button>
                  <div class="position-relative flex-shrink-0">
                    <div class="chat-avatar overflow-hidden" [ngClass]="conv.isGroup ? 'group-avatar' : 'peer-avatar'">
                      @if (resolveAvatar(conv.avatarUrl); as src) {
                        <img [src]="src" [alt]="conv.title" class="w-100 h-100 object-fit-cover" />
                      } @else if (conv.isGroup) {
                        <i class="bi bi-people-fill"></i>
                      } @else {
                        <span>{{ getInitials(conv.title) }}</span>
                      }
                    </div>
                    @if (!conv.isGroup && conv.isPeerOnline) {
                      <span class="presence-dot bg-success"></span>
                    }
                  </div>
                  <div class="min-w-0">
                    <div class="fw-bold text-dark text-truncate">{{ conv.title }}</div>
                    <small class="d-block text-truncate" [ngClass]="typingLabel() || (!conv.isGroup && conv.isPeerOnline) ? 'text-success fw-medium' : 'text-muted'">
                      {{ getConversationSubtitle(conv) }}
                    </small>
                  </div>
                </div>

                <div class="d-flex align-items-center gap-1 flex-shrink-0">
                  <button
                    type="button"
                    class="btn btn-sm"
                    [ngClass]="showThreadSearch() ? 'btn-primary' : 'btn-outline-secondary'"
                    title="Search messages"
                    (click)="toggleThreadSearch()">
                    <i class="bi bi-search"></i>
                  </button>
                  <button
                    type="button"
                    class="btn btn-sm"
                    [ngClass]="starredOnly() ? 'btn-warning text-dark' : 'btn-outline-secondary'"
                    title="Starred messages"
                    (click)="starredOnly.set(!starredOnly())">
                    <i class="bi" [ngClass]="starredOnly() ? 'bi-star-fill' : 'bi-star'"></i>
                  </button>

                  @if (conv.isGroup) {
                    <input #groupAvatarInput type="file" accept="image/png, image/jpeg, image/jpg" class="d-none" (change)="onGroupAvatarSelected($event, conv)" />
                    <button
                      type="button"
                      class="btn btn-sm btn-outline-secondary"
                      title="Change group picture"
                      [disabled]="isUpdatingGroupAvatar()"
                      (click)="groupAvatarInput.click()">
                      @if (isUpdatingGroupAvatar()) {
                        <span class="spinner-border spinner-border-sm"></span>
                      } @else {
                        <i class="bi bi-camera"></i>
                      }
                    </button>
                    <button type="button" class="btn btn-sm btn-outline-primary" title="Group info & members" (click)="openMembersModal()">
                      <i class="bi bi-people"></i>
                      <span class="d-none d-lg-inline ms-1">{{ conv.memberCount }}</span>
                    </button>
                    <button type="button" class="btn btn-sm btn-outline-danger" title="Leave group" (click)="onLeaveGroup(conv)">
                      <i class="bi bi-box-arrow-right"></i>
                    </button>
                  }
                </div>
              </div>

              <!-- Thread Search Bar -->
              @if (showThreadSearch()) {
                <div class="px-3 py-2 border-bottom bg-light d-flex align-items-center gap-2">
                  <div class="input-group input-group-sm">
                    <span class="input-group-text bg-white border-end-0 text-muted"><i class="bi bi-search"></i></span>
                    <input
                      type="text"
                      class="form-control border-start-0"
                      placeholder="Search inside this chat..."
                      [ngModel]="threadSearch()"
                      (ngModelChange)="threadSearch.set($event)" />
                    @if (threadSearch()) {
                      <button type="button" class="btn btn-outline-secondary" (click)="threadSearch.set('')">Clear</button>
                    }
                  </div>
                </div>
              }

              @if (starredOnly()) {
                <div class="px-3 py-1 border-bottom bg-warning-subtle d-flex justify-content-between align-items-center small">
                  <span><i class="bi bi-star-fill text-warning me-1"></i> Showing starred messages ({{ visibleMessages().length }})</span>
                  <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none" (click)="starredOnly.set(false)">Show all</button>
                </div>
              }

              <!-- Messages Feed -->
              <div
                #messagesContainer
                class="flex-grow-1 p-3 overflow-auto chat-messages-bg d-flex flex-column gap-2 position-relative"
                (scroll)="onMessagesScroll()">
                @if (isLoadingMessages()) {
                  <div class="m-auto text-center text-muted small">
                    <div class="spinner-border spinner-border-sm text-primary mb-2" role="status"></div>
                    <div>Loading messages...</div>
                  </div>
                } @else if (visibleMessages().length === 0) {
                  <div class="m-auto text-center text-muted p-4">
                    <i class="bi bi-chat-square-heart fs-1 d-block mb-2 text-success opacity-50"></i>
                    <div class="fw-semibold text-dark">
                      {{ starredOnly() || threadSearch() ? 'No matching messages' : 'Start the conversation' }}
                    </div>
                    <small>
                      {{ starredOnly() || threadSearch() ? 'Try clearing filters or search keywords.' : 'Send a message, voice note, image, or study folder below!' }}
                    </small>
                  </div>
                } @else {
                  @for (msg of visibleMessages(); track msg.id; let idx = $index) {
                    @if (shouldShowDateDivider(idx)) {
                      <div class="text-center my-2">
                        <span class="date-pill shadow-xs">{{ formatDateDivider(msg.sentAtUtc) }}</span>
                      </div>
                    }

                    <div
                      [id]="'chat-msg-' + msg.id"
                      class="d-flex flex-column message-row position-relative"
                      [class.align-items-end]="isOwnMessage(msg)"
                      [class.align-items-start]="!isOwnMessage(msg)"
                      [class.msg-highlight]="highlightedMessageId() === msg.id">
                      @if (!isOwnMessage(msg) && conv.isGroup) {
                        <small class="text-muted fw-semibold mb-1 px-1" style="font-size: 0.72rem;">
                          {{ msg.senderName }}
                        </small>
                      }

                      <div class="d-flex align-items-end gap-1" [class.flex-row-reverse]="isOwnMessage(msg)">
                        <div class="message-bubble px-3 py-2 shadow-xs position-relative" [ngClass]="isOwnMessage(msg) ? 'bubble-own' : 'bubble-peer'">
                          @if (msg.isForwarded && !msg.isDeleted) {
                            <div class="fst-italic text-muted mb-1 d-flex align-items-center gap-1" style="font-size: 0.7rem;">
                              <i class="bi bi-forward-fill"></i> Forwarded
                            </div>
                          }

                          @if (msg.replyTo && !msg.isDeleted) {
                            <div
                              class="reply-quote-box rounded-2 px-2 py-1 mb-2 cursor-pointer"
                              [ngClass]="isOwnMessage(msg) ? 'reply-own' : 'reply-peer'"
                              (click)="scrollToMessage(msg.replyTo.messageId)">
                              <div class="fw-semibold text-truncate" style="font-size: 0.74rem;">{{ msg.replyTo.senderName }}</div>
                              <div class="text-muted text-truncate" style="font-size: 0.74rem;">{{ msg.replyTo.contentSnippet }}</div>
                            </div>
                          }

                          @if (msg.isDeleted) {
                            <div class="fst-italic text-muted d-flex align-items-center gap-1 small">
                              <i class="bi bi-slash-circle"></i> This message was deleted
                            </div>
                          } @else {
                            @if (msg.attachments?.length) {
                              <div class="d-flex flex-column gap-2 mb-1">
                                @for (att of msg.attachments; track att.id) {
                                  @if (att.kind === 'Image') {
                                    <div class="chat-img-wrap rounded-3 overflow-hidden position-relative">
                                      @if (attachmentBlobUrls()[att.id]; as imgSrc) {
                                        <img
                                          [src]="imgSrc"
                                          [alt]="att.fileName"
                                          class="img-fluid chat-preview-img cursor-pointer"
                                          (click)="openImageLightbox(att, imgSrc)" />
                                      } @else {
                                        <div class="p-3 text-center small text-muted">
                                          <span class="spinner-border spinner-border-sm me-1"></span> Loading image...
                                        </div>
                                      }
                                    </div>
                                  } @else if (att.kind === 'Audio') {
                                    <div class="audio-bubble p-2 rounded-3" [ngClass]="isOwnMessage(msg) ? 'chip-own' : 'chip-peer'">
                                      <div class="d-flex align-items-center gap-2 mb-1 small fw-semibold text-dark">
                                        <i class="bi bi-mic-fill text-success"></i>
                                        <span class="text-truncate">{{ att.fileName }}</span>
                                      </div>
                                      @if (attachmentBlobUrls()[att.id]; as audioSrc) {
                                        <audio controls preload="metadata" [src]="audioSrc" class="chat-audio-player"></audio>
                                      } @else {
                                        <button type="button" class="btn btn-sm btn-outline-success" (click)="preloadSingleAttachment(att.id)">
                                          <i class="bi bi-play-fill me-1"></i>Load Voice Note
                                        </button>
                                      }
                                    </div>
                                  } @else {
                                    <div
                                      class="attachment-chip rounded-3 p-2 d-flex align-items-center justify-content-between gap-2"
                                      [ngClass]="isOwnMessage(msg) ? 'chip-own' : 'chip-peer'">
                                      <div class="d-flex align-items-center gap-2 min-w-0">
                                        <i class="bi fs-4 flex-shrink-0" [ngClass]="att.kind === 'FolderArchive' ? 'bi-folder-fill text-warning' : 'bi-file-earmark-arrow-down-fill text-primary'"></i>
                                        <div class="min-w-0">
                                          <div class="fw-semibold small text-truncate text-dark">{{ att.fileName }}</div>
                                          <div class="text-muted" style="font-size: 0.72rem;">
                                            @if (att.kind === 'FolderArchive') {
                                              <span>{{ att.itemCount }} files &bull; </span>
                                            }
                                            <span>{{ formatBytes(att.sizeBytes) }}</span>
                                          </div>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        class="btn btn-sm btn-outline-primary flex-shrink-0"
                                        [disabled]="downloadingId() === att.id"
                                        (click)="downloadAttachment(att)">
                                        @if (downloadingId() === att.id) {
                                          <span class="spinner-border spinner-border-sm"></span>
                                        } @else {
                                          <i class="bi bi-download"></i>
                                        }
                                      </button>
                                    </div>
                                  }
                                }
                              </div>
                            }

                            @if (msg.content) {
                              <div class="text-break" style="white-space: pre-wrap;">{{ msg.content }}</div>
                            }
                          }

                          <div class="d-flex align-items-center justify-content-end gap-1 mt-1" style="font-size: 0.68rem; color: #64748b;">
                            @if (msg.isStarred) {
                              <i class="bi bi-star-fill text-warning" title="Starred"></i>
                            }
                            @if (msg.isEdited && !msg.isDeleted) {
                              <span>edited</span>
                            }
                            <span>{{ msg.sentAtUtc | date:'shortTime' }}</span>
                            @if (isOwnMessage(msg) && !msg.isDeleted) {
                              <i
                                class="bi bi-check2-all fs-6 lh-1"
                                [class.text-info]="isMessageRead(msg, conv)"
                                [title]="isMessageRead(msg, conv) ? 'Read' : 'Delivered'"></i>
                            }
                          </div>
                        </div>

                        <!-- Compact Message Action Menu Trigger -->
                        @if (!msg.isDeleted) {
                          <button
                            type="button"
                            class="btn btn-sm btn-light border rounded-circle msg-menu-btn flex-shrink-0"
                            title="Message actions"
                            (click)="toggleMessageMenu(msg.id)">
                            <i class="bi bi-three-dots-vertical"></i>
                          </button>
                        }
                      </div>

                      <!-- Reaction Summary Pills -->
                      @if (getGroupedReactions(msg).length > 0 && !msg.isDeleted) {
                        <div class="d-flex flex-wrap gap-1 mt-1 px-1">
                          @for (rg of getGroupedReactions(msg); track rg.emoji) {
                            <button
                              type="button"
                              class="btn btn-sm py-0 px-2 rounded-pill reaction-pill"
                              [ngClass]="rg.reactedByMe ? 'reaction-mine' : 'bg-white border'"
                              [title]="rg.usersLabel"
                              (click)="onReactToMessage(msg, rg.emoji)">
                              <span>{{ rg.emoji }}</span>
                              @if (rg.count > 1) {
                                <span class="ms-1 small">{{ rg.count }}</span>
                              }
                            </button>
                          }
                        </div>
                      }

                      <!-- Expanded Message Action Bar -->
                      @if (activeMessageMenuId() === msg.id && !msg.isDeleted) {
                        <div class="msg-action-popover card border shadow-sm p-1 mt-1 d-flex flex-row flex-wrap align-items-center gap-1">
                          @for (emoji of quickReactions; track emoji) {
                            <button type="button" class="btn btn-sm btn-light p-1 lh-1" (click)="onReactToMessage(msg, emoji)">{{ emoji }}</button>
                          }
                          <div class="vr mx-1"></div>
                          <button type="button" class="btn btn-sm btn-light" title="Reply" (click)="startReply(msg)">
                            <i class="bi bi-reply-fill"></i>
                          </button>
                          <button type="button" class="btn btn-sm btn-light" title="Star / Unstar" (click)="onToggleStar(msg)">
                            <i class="bi" [ngClass]="msg.isStarred ? 'bi-star-fill text-warning' : 'bi-star'"></i>
                          </button>
                          <button type="button" class="btn btn-sm btn-light" title="Forward" (click)="openForwardModal(msg)">
                            <i class="bi bi-forward-fill"></i>
                          </button>
                          @if (isOwnMessage(msg) && msg.content) {
                            <button type="button" class="btn btn-sm btn-light" title="Edit" (click)="startEdit(msg)">
                              <i class="bi bi-pencil"></i>
                            </button>
                          }
                          @if (isOwnMessage(msg)) {
                            <button type="button" class="btn btn-sm btn-light text-danger" title="Delete" (click)="onDeleteMessage(msg)">
                              <i class="bi bi-trash3"></i>
                            </button>
                          }
                        </div>
                      }
                    </div>
                  }
                }
              </div>

              <!-- Reply Preview Banner -->
              @if (replyingTo(); as rep) {
                <div class="px-3 py-2 border-top bg-light d-flex align-items-center justify-content-between gap-2">
                  <div class="reply-quote-box reply-peer rounded-2 px-2 py-1 flex-grow-1 min-w-0">
                    <div class="fw-semibold small text-primary text-truncate">Replying to {{ rep.senderName }}</div>
                    <div class="small text-muted text-truncate">{{ getReplyPreviewText(rep) }}</div>
                  </div>
                  <button type="button" class="btn btn-sm btn-outline-secondary py-0 px-2" (click)="replyingTo.set(null)">
                    <i class="bi bi-x-lg"></i>
                  </button>
                </div>
              }

              <!-- Edit Banner -->
              @if (editingMessage(); as ed) {
                <div class="px-3 py-2 border-top bg-info-subtle d-flex align-items-center justify-content-between gap-2">
                  <div class="min-w-0 small">
                    <div class="fw-semibold text-primary"><i class="bi bi-pencil me-1"></i>Editing message</div>
                    <div class="text-muted text-truncate">{{ ed.content }}</div>
                  </div>
                  <button type="button" class="btn btn-sm btn-outline-secondary py-0 px-2" (click)="cancelEdit()">
                    <i class="bi bi-x-lg"></i>
                  </button>
                </div>
              }

              <!-- Staged Attachment Banner + Upload Progress -->
              @if (stagedFiles().length > 0) {
                <div class="px-3 py-2 border-top bg-light d-flex flex-wrap align-items-center justify-content-between gap-2">
                  <div class="d-flex align-items-center gap-2 min-w-0">
                    <i class="bi fs-5 text-primary" [ngClass]="stagedAsFolder() ? 'bi-folder-fill text-warning' : 'bi-paperclip'"></i>
                    <div class="min-w-0 small">
                      <span class="fw-semibold text-dark text-truncate d-block">
                        @if (stagedAsFolder()) {
                          Folder: {{ stagedFolderName() }} ({{ stagedFiles().length }} files)
                        } @else if (stagedFiles().length === 1) {
                          {{ stagedFiles()[0].name }}
                        } @else {
                          {{ stagedFiles().length }} files selected
                        }
                      </span>
                      <span class="text-muted">{{ formatBytes(stagedTotalBytes()) }}</span>
                    </div>
                  </div>
                  <div class="d-flex align-items-center gap-2">
                    @if (uploadProgress() !== null) {
                      <span class="badge bg-primary">{{ uploadProgress() }}%</span>
                    }
                    <button type="button" class="btn btn-sm btn-outline-danger py-0 px-2" [disabled]="isSending()" (click)="clearStagedFiles()">
                      <i class="bi bi-x-lg"></i>
                    </button>
                  </div>
                </div>
              }

              <!-- Hidden File/Image/Folder Inputs -->
              <input #imageInput type="file" accept="image/*" multiple class="d-none" (change)="onImagesSelected($event)" />
              <input #fileInput type="file" multiple class="d-none" (change)="onFilesSelected($event)" />
              <input #folderInput type="file" webkitdirectory directory multiple class="d-none" (change)="onFolderSelected($event)" />

              <!-- Floating Emoji Picker -->
              @if (showEmojiPicker()) {
                <div class="emoji-picker-popover card border shadow-sm p-2">
                  <div class="d-flex flex-wrap gap-1" style="max-width: 240px;">
                    @for (emoji of composerEmojis; track emoji) {
                      <button type="button" class="btn btn-sm btn-light p-1 fs-6 lh-1" (click)="insertEmoji(emoji)">{{ emoji }}</button>
                    }
                  </div>
                </div>
              }

              <!-- Voice Recording Bar OR Message Composer -->
              @if (isRecordingVoice()) {
                <div class="p-2 p-sm-3 border-top bg-white d-flex align-items-center justify-content-between gap-2">
                  <div class="d-flex align-items-center gap-2 text-danger fw-semibold small">
                    <span class="recording-pulse"></span>
                    <span>Recording voice note... {{ formatDuration(recordingSeconds()) }}</span>
                  </div>
                  <div class="d-flex align-items-center gap-2">
                    <button type="button" class="btn btn-sm btn-outline-danger" (click)="cancelVoiceRecording()">
                      <i class="bi bi-trash3 me-1"></i>Cancel
                    </button>
                    <button type="button" class="btn btn-sm btn-success" (click)="sendVoiceRecording()">
                      <i class="bi bi-send-fill me-1"></i>Send Voice
                    </button>
                  </div>
                </div>
              } @else {
                <form class="p-2 p-sm-3 border-top bg-white" (ngSubmit)="onSendMessage()">
                  <div class="d-flex align-items-end gap-1 gap-sm-2">
                    <div class="d-flex align-items-center gap-1 flex-shrink-0">
                      <button type="button" class="btn btn-outline-secondary btn-sm px-2" title="Emoji" (click)="showEmojiPicker.set(!showEmojiPicker())">
                        <i class="bi bi-emoji-smile"></i>
                      </button>
                      <button type="button" class="btn btn-outline-secondary btn-sm px-2" title="Share Images" [disabled]="isSending() || !!editingMessage()" (click)="imageInput.click()">
                        <i class="bi bi-image"></i>
                      </button>
                      <button type="button" class="btn btn-outline-secondary btn-sm px-2" title="Share Files" [disabled]="isSending() || !!editingMessage()" (click)="fileInput.click()">
                        <i class="bi bi-paperclip"></i>
                      </button>
                      <button type="button" class="btn btn-outline-secondary btn-sm px-2 d-none d-sm-inline-flex" title="Share Folder" [disabled]="isSending() || !!editingMessage()" (click)="folderInput.click()">
                        <i class="bi bi-folder2-open"></i>
                      </button>
                    </div>
                    <textarea
                      rows="1"
                      maxlength="2000"
                      class="form-control flex-grow-1"
                      [placeholder]="editingMessage() ? 'Update message...' : stagedFiles().length ? 'Add an optional caption...' : 'Type a message...'"
                      [ngModel]="draftMessage()"
                      (ngModelChange)="onDraftChange($event)"
                      (keydown)="onComposerKeydown($event)"
                      name="draftMessage"></textarea>
                    @if (!draftMessage().trim() && stagedFiles().length === 0 && !editingMessage()) {
                      <button
                        type="button"
                        class="btn btn-success px-3 d-inline-flex align-items-center gap-1 flex-shrink-0"
                        title="Record Voice Note"
                        (click)="startVoiceRecording()">
                        <i class="bi bi-mic-fill"></i>
                      </button>
                    } @else {
                      <button
                        type="submit"
                        class="btn btn-primary px-3 d-inline-flex align-items-center gap-1 flex-shrink-0"
                        [disabled]="(!draftMessage().trim() && stagedFiles().length === 0) || isSending()">
                        @if (isSending()) {
                          <span class="spinner-border spinner-border-sm" role="status"></span>
                        } @else {
                          <i class="bi" [ngClass]="editingMessage() ? 'bi-check-lg' : 'bi-send-fill'"></i>
                          <span class="d-none d-sm-inline">{{ editingMessage() ? 'Save' : 'Send' }}</span>
                        }
                      </button>
                    }
                  </div>
                </form>
              }
            } @else {
              <!-- Empty Desktop Thread Prompt -->
              <div class="m-auto text-center p-4 text-muted">
                <div class="d-inline-flex align-items-center justify-content-center rounded-circle bg-success bg-opacity-10 text-success mb-3" style="width: 64px; height: 64px;">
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

      <!-- Image Lightbox Modal -->
      @if (lightboxImage(); as lb) {
        <div class="chat-modal-backdrop" (click)="lightboxImage.set(null)">
          <div class="card border-0 shadow-lg overflow-hidden" style="max-width: 90vw; max-height: 90vh;" (click)="$event.stopPropagation()">
            <div class="card-header bg-white d-flex justify-content-between align-items-center gap-3 py-2 px-3">
              <span class="fw-semibold small text-truncate">{{ lb.att.fileName }}</span>
              <div class="d-flex align-items-center gap-2">
                <button type="button" class="btn btn-sm btn-outline-primary" (click)="downloadAttachment(lb.att)">
                  <i class="bi bi-download me-1"></i>Download
                </button>
                <button type="button" class="btn-close" aria-label="Close" (click)="lightboxImage.set(null)"></button>
              </div>
            </div>
            <div class="bg-dark d-flex align-items-center justify-content-center p-2" style="max-height: 80vh;">
              <img [src]="lb.src" [alt]="lb.att.fileName" class="img-fluid" style="max-height: 76vh; object-fit: contain;" />
            </div>
          </div>
        </div>
      }

      <!-- Forward Message Modal -->
      @if (modalMode() === 'forward' && forwardingMessage(); as fMsg) {
        <div class="chat-modal-backdrop" (click)="closeModal()">
          <div class="chat-modal card border-0 shadow-lg" (click)="$event.stopPropagation()">
            <div class="card-header bg-white d-flex justify-content-between align-items-center py-3">
              <h5 class="fw-bold mb-0">Forward Message</h5>
              <button type="button" class="btn-close" aria-label="Close" (click)="closeModal()"></button>
            </div>
            <div class="card-body p-3">
              <div class="p-2 rounded bg-light small text-muted mb-3 text-truncate">
                "{{ getReplyPreviewText(fMsg) }}"
              </div>
              <div class="small fw-semibold mb-2">Choose Chats or Groups ({{ forwardTargetIds().length }} selected)</div>
              <div class="peer-list overflow-auto border rounded mb-3">
                @for (c of conversations(); track c.id) {
                  <label class="d-flex align-items-center gap-2 p-2 border-bottom mb-0 cursor-pointer">
                    <input
                      type="checkbox"
                      class="form-check-input mt-0"
                      [checked]="forwardTargetIds().includes(c.id)"
                      (change)="toggleForwardTarget(c.id)" />
                    <span class="small fw-semibold text-truncate">{{ c.title }}</span>
                  </label>
                }
              </div>
              <div class="d-flex justify-content-end gap-2">
                <button type="button" class="btn btn-outline-secondary btn-sm" (click)="closeModal()">Cancel</button>
                <button
                  type="button"
                  class="btn btn-success btn-sm"
                  [disabled]="forwardTargetIds().length === 0 || isSubmittingModal()"
                  (click)="submitForward()">
                  <i class="bi bi-forward-fill me-1"></i>
                  {{ isSubmittingModal() ? 'Forwarding...' : 'Forward (' + forwardTargetIds().length + ')' }}
                </button>
              </div>
            </div>
          </div>
        </div>
      }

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
                      <div class="position-relative flex-shrink-0">
                        <div class="chat-avatar peer-avatar overflow-hidden">
                          @if (resolveAvatar(peer.profileImageUrl); as src) {
                            <img [src]="src" [alt]="peer.fullName" class="w-100 h-100 object-fit-cover" />
                          } @else {
                            <span>{{ getInitials(peer.fullName) }}</span>
                          }
                        </div>
                        @if (peer.isOnline) {
                          <span class="presence-dot bg-success"></span>
                        }
                      </div>
                      <div class="min-w-0 flex-grow-1">
                        <div class="fw-semibold text-dark text-truncate">{{ peer.fullName }}</div>
                        <small class="text-muted d-block text-truncate">{{ peer.isOnline ? 'Online now' : peer.email }}</small>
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

      <!-- Group Members & Info Modal -->
      @if (modalMode() === 'members' && activeConversation(); as conv) {
        <div class="chat-modal-backdrop" (click)="closeModal()">
          <div class="chat-modal card border-0 shadow-lg" (click)="$event.stopPropagation()">
            <div class="card-header bg-white d-flex justify-content-between align-items-center py-3">
              <h5 class="fw-bold mb-0">{{ conv.title }} Info</h5>
              <button type="button" class="btn-close" aria-label="Close" (click)="closeModal()"></button>
            </div>
            <div class="card-body p-3 overflow-auto" style="max-height: 75vh;">
              <!-- Rename Group -->
              <label class="form-label small fw-semibold mb-1">Group Name</label>
              <div class="input-group input-group-sm mb-3">
                <input
                  type="text"
                  maxlength="120"
                  class="form-control"
                  [ngModel]="editGroupTitle()"
                  (ngModelChange)="editGroupTitle.set($event)" />
                <button
                  type="button"
                  class="btn btn-outline-primary"
                  [disabled]="!editGroupTitle().trim() || editGroupTitle().trim() === conv.title || isSubmittingModal()"
                  (click)="saveGroupTitle(conv.id)">
                  Save
                </button>
              </div>

              <!-- Group Profile Picture Controls -->
              <input #modalGroupAvatarInput type="file" accept="image/png, image/jpeg, image/jpg" class="d-none" (change)="onGroupAvatarSelected($event, conv)" />
              <div class="d-flex align-items-center justify-content-between gap-3 p-2 mb-3 rounded-3 bg-light">
                <div class="d-flex align-items-center gap-2 min-w-0">
                  <div class="chat-avatar group-avatar flex-shrink-0 overflow-hidden">
                    @if (resolveAvatar(conv.avatarUrl); as gSrc) {
                      <img [src]="gSrc" [alt]="conv.title" class="w-100 h-100 object-fit-cover" />
                    } @else {
                      <i class="bi bi-people-fill"></i>
                    }
                  </div>
                  <div class="min-w-0">
                    <div class="fw-semibold small text-truncate">Group Picture</div>
                    <small class="text-muted">JPG or PNG, max 2 MB</small>
                  </div>
                </div>
                <div class="d-flex gap-1 flex-shrink-0">
                  <button type="button" class="btn btn-sm btn-outline-primary" [disabled]="isUpdatingGroupAvatar()" (click)="modalGroupAvatarInput.click()">
                    {{ conv.avatarUrl ? 'Change' : 'Add Photo' }}
                  </button>
                  @if (conv.avatarUrl) {
                    <button type="button" class="btn btn-sm btn-outline-danger" [disabled]="isUpdatingGroupAvatar()" (click)="onRemoveGroupAvatar(conv)">
                      <i class="bi bi-trash3"></i>
                    </button>
                  }
                </div>
              </div>

              <div class="small fw-semibold text-uppercase text-muted mb-2">Members ({{ conv.members.length }})</div>
              <div class="peer-list overflow-auto border rounded mb-3" style="max-height: 150px;">
                @for (m of conv.members; track m.userId) {
                  <div class="d-flex align-items-center justify-content-between gap-2 p-2 border-bottom">
                    <div class="min-w-0">
                      <div class="fw-semibold small text-truncate">
                        {{ m.fullName }}
                        @if (m.isOnline) {
                          <span class="badge bg-success-subtle text-success ms-1">Online</span>
                        }
                      </div>
                      <small class="text-muted text-truncate d-block">{{ m.email }}</small>
                    </div>
                    @if (m.isAdmin) {
                      <span class="badge bg-primary-subtle text-primary">Group Admin</span>
                    }
                  </div>
                }
              </div>

              <div class="small fw-semibold text-uppercase text-muted mb-2">Add More Students</div>
              <div class="peer-list overflow-auto border rounded mb-3" style="max-height: 130px;">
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
    .presence-dot {
      position: absolute;
      bottom: 0;
      right: 0;
      width: 11px;
      height: 11px;
      border-radius: 50%;
      border: 2px solid #fff;
    }
    .conv-active {
      background-color: rgba(16, 185, 129, 0.08) !important;
      border-left: 3px solid #10b981 !important;
    }
    .chat-messages-bg {
      background-color: #efeae2;
      background-image: radial-gradient(rgba(15, 23, 42, 0.06) 1px, transparent 1px);
      background-size: 18px 18px;
    }
    .date-pill {
      display: inline-block;
      background: rgba(255, 255, 255, 0.92);
      color: #475569;
      font-size: 0.72rem;
      font-weight: 600;
      padding: 0.2rem 0.75rem;
      border-radius: 999px;
      border: 1px solid rgba(226, 232, 240, 0.8);
    }
    .message-bubble {
      max-width: 78%;
      border-radius: 0.95rem;
      font-size: 0.92rem;
    }
    .bubble-own {
      background: #d9fdd3;
      color: #0f172a;
      border: 1px solid #bbf7d0;
      border-bottom-right-radius: 0.25rem;
    }
    .bubble-peer {
      background-color: #ffffff;
      color: #0f172a;
      border: 1px solid #e2e8f0;
      border-bottom-left-radius: 0.25rem;
    }
    .reply-quote-box {
      border-left: 3px solid #10b981;
      font-size: 0.82rem;
    }
    .reply-own {
      background: rgba(16, 185, 129, 0.14);
    }
    .reply-peer {
      background: #f1f5f9;
      border-left-color: #4f46e5;
    }
    .msg-menu-btn {
      width: 26px;
      height: 26px;
      padding: 0;
      font-size: 0.75rem;
      opacity: 0.7;
    }
    .message-row:hover .msg-menu-btn,
    .msg-menu-btn:focus {
      opacity: 1;
    }
    .msg-action-popover {
      z-index: 20;
      border-radius: 0.75rem;
      max-width: 100%;
    }
    .reaction-pill {
      font-size: 0.78rem;
      line-height: 1.4;
    }
    .reaction-mine {
      background: #e0e7ff;
      border: 1px solid #818cf8;
      color: #3730a3;
    }
    .msg-highlight .message-bubble {
      box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.45) !important;
      transition: box-shadow 0.3s ease;
    }
    .emoji-picker-popover {
      position: absolute;
      bottom: 62px;
      left: 12px;
      z-index: 30;
    }
    .recording-pulse {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: #dc2626;
      display: inline-block;
      animation: pulseDot 1s infinite ease-in-out;
    }
    @keyframes pulseDot {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.35; transform: scale(1.25); }
    }
    .chat-audio-player {
      max-width: 220px;
      height: 34px;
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
    .chat-preview-img {
      max-height: 220px;
      width: auto;
      object-fit: cover;
      display: block;
    }
    .attachment-chip {
      min-width: 200px;
    }
    .chip-own {
      background: rgba(255, 255, 255, 0.65);
      border: 1px solid rgba(16, 185, 129, 0.3);
    }
    .chip-peer {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
    }
    @media (max-width: 767.98px) {
      .chat-shell {
        height: calc(100dvh - 220px);
        min-height: 380px;
      }
      .message-bubble {
        max-width: 86%;
      }
      .attachment-chip {
        min-width: 165px;
      }
    }
  `]
})
export class StudentChatComponent implements OnInit, OnDestroy {
  chatService = inject(ChatService);
  private profileService = inject(ProfileService);
  authService = inject(AuthService);
  private toastService = inject(ToastService);
  private confirmService = inject(ConfirmDialogService);

  @ViewChild('messagesContainer') private messagesContainer?: ElementRef<HTMLDivElement>;

  readonly quickReactions = ['❤️', '👍', '😂', '😮', '🙏', '🔥'];
  readonly composerEmojis = ['👍', '❤️', '😂', '🎉', '🔥', '👏', '🙏', '💯', '✅', '📚', '📝', '🎯', '🤔', '😮', '😎', '✨'];

  conversations = signal<ChatConversationDto[]>([]);
  activeConversation = signal<ChatConversationDto | null>(null);
  messages = signal<ChatMessageDto[]>([]);
  peers = signal<ChatPeerDto[]>([]);

  isLoadingConversations = signal(true);
  isLoadingMessages = signal(false);
  isLoadingPeers = signal(false);
  isSending = signal(false);
  isSubmittingModal = signal(false);
  isUpdatingMyAvatar = signal(false);
  isUpdatingGroupAvatar = signal(false);

  isMobileThreadOpen = signal(false);
  modalMode = signal<'none' | 'direct' | 'group' | 'members' | 'forward'>('none');

  conversationFilter = signal('');
  threadSearch = signal('');
  showThreadSearch = signal(false);
  starredOnly = signal(false);
  peerSearch = signal('');
  groupTitle = signal('');
  editGroupTitle = signal('');
  selectedPeerIds = signal<string[]>([]);
  forwardTargetIds = signal<string[]>([]);
  forwardingMessage = signal<ChatMessageDto | null>(null);

  draftMessage = signal('');
  typingLabel = signal<string | null>(null);
  showEmojiPicker = signal(false);
  replyingTo = signal<ChatMessageDto | null>(null);
  editingMessage = signal<ChatMessageDto | null>(null);
  activeMessageMenuId = signal<string | null>(null);
  highlightedMessageId = signal<string | null>(null);

  stagedFiles = signal<File[]>([]);
  stagedRelativePaths = signal<string[]>([]);
  stagedAsFolder = signal(false);
  stagedFolderName = signal('');
  uploadProgress = signal<number | null>(null);
  downloadingId = signal<string | null>(null);
  attachmentBlobUrls = signal<Record<string, string>>({});
  lightboxImage = signal<{ att: ChatAttachmentDto; src: string } | null>(null);

  isRecordingVoice = signal(false);
  recordingSeconds = signal(0);

  stagedTotalBytes = computed(() => this.stagedFiles().reduce((sum, f) => sum + f.size, 0));

  filteredConversations = computed(() => {
    const term = this.conversationFilter().trim().toLowerCase();
    if (!term) return this.conversations();
    return this.conversations().filter(c =>
      c.title.toLowerCase().includes(term) ||
      (c.lastMessagePreview || '').toLowerCase().includes(term)
    );
  });

  visibleMessages = computed(() => {
    let list = this.messages();
    if (this.starredOnly()) {
      list = list.filter(m => !!m.isStarred);
    }
    const q = this.threadSearch().trim().toLowerCase();
    if (q) {
      list = list.filter(m =>
        m.content.toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q) ||
        (m.attachments ?? []).some(a => a.fileName.toLowerCase().includes(q))
      );
    }
    return list;
  });

  nonMemberPeers = computed(() => {
    const conv = this.activeConversation();
    if (!conv) return this.peers();
    const existing = new Set(conv.members.map(m => m.userId));
    return this.peers().filter(p => !existing.has(p.id));
  });

  private subs: Subscription[] = [];
  private typingTimeout: any = null;
  private highlightTimeout: any = null;
  private lastTypingSentAt = 0;
  private fallbackPollTimer: any = null;
  private mediaRecorder: MediaRecorder | null = null;
  private audioChunks: BlobPart[] = [];
  private recordTimer: any = null;
  private sendVoiceAfterStop = false;

  ngOnInit(): void {
    this.loadConversations();
    this.chatService.connectRealtime();

    this.subs.push(
      this.chatService.messageReceived$.subscribe(msg => this.handleIncomingMessage(msg)),
      this.chatService.messageUpdated$?.subscribe(msg => this.handleMessageUpdated(msg)),
      this.chatService.conversationUpdated$.subscribe(() => this.loadConversations(false)),
      this.chatService.conversationRead$?.subscribe(evt => this.handleConversationRead(evt)),
      this.chatService.presenceChanged$?.subscribe(evt => this.handlePresenceChanged(evt)),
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
    this.subs.forEach(s => s?.unsubscribe());
    clearTimeout(this.typingTimeout);
    clearTimeout(this.highlightTimeout);
    clearInterval(this.fallbackPollTimer);
    clearInterval(this.recordTimer);
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      this.sendVoiceAfterStop = false;
      this.mediaRecorder.stop();
    }
    Object.values(this.attachmentBlobUrls()).forEach(url => URL.revokeObjectURL(url));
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
    this.replyingTo.set(null);
    this.editingMessage.set(null);
    this.activeMessageMenuId.set(null);
    this.showEmojiPicker.set(false);
    this.conversations.update(list => list.map(c => c.id === conv.id ? { ...c, unreadCount: 0 } : c));
    this.chatService.joinConversation(conv.id);
    this.loadMessages(conv.id, true);
  }

  loadMessages(conversationId: string, showLoader: boolean = true): void {
    if (showLoader) this.isLoadingMessages.set(true);
    this.chatService.getMessages(conversationId).subscribe({
      next: (msgs) => {
        this.messages.set(msgs);
        this.preloadMessageAttachments(msgs);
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
    if (conv && val.trim() && !this.editingMessage() && Date.now() - this.lastTypingSentAt > 1800) {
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
    const editing = this.editingMessage();
    if (!conv || this.isSending()) return;

    this.showEmojiPicker.set(false);

    if (editing) {
      if (!content) return;
      this.isSending.set(true);
      this.chatService.editMessage(editing.id, content).subscribe({
        next: (updated) => {
          this.isSending.set(false);
          this.editingMessage.set(null);
          this.draftMessage.set('');
          this.handleMessageUpdated(updated, true);
        },
        error: (err) => {
          this.isSending.set(false);
          this.toastService.showError(err.error?.detail || err.error?.message || 'Unable to edit message.', 'Error');
        }
      });
      return;
    }

    const files = this.stagedFiles();
    if (!content && files.length === 0) return;

    const replyId = this.replyingTo()?.id || null;
    this.isSending.set(true);

    if (files.length > 0) {
      this.uploadProgress.set(0);
      this.chatService.sendAttachments(
        conv.id,
        files,
        this.stagedRelativePaths(),
        content || undefined,
        this.stagedAsFolder(),
        this.stagedFolderName() || undefined,
        replyId
      ).subscribe({
        next: (event) => {
          if (event.type === HttpEventType.UploadProgress && event.total) {
            this.uploadProgress.set(Math.round((100 * event.loaded) / event.total));
          } else if (event.type === HttpEventType.Response && event.body) {
            this.isSending.set(false);
            this.uploadProgress.set(null);
            this.draftMessage.set('');
            this.replyingTo.set(null);
            this.clearStagedFiles();
            this.handleIncomingMessage(event.body);
          }
        },
        error: (err) => {
          this.isSending.set(false);
          this.uploadProgress.set(null);
          this.toastService.showError(err.error?.detail || err.error?.message || 'Unable to upload attachment.', 'Upload Failed');
        }
      });
      return;
    }

    this.chatService.sendMessage(conv.id, content, replyId).subscribe({
      next: (sent) => {
        this.isSending.set(false);
        this.draftMessage.set('');
        this.replyingTo.set(null);
        this.handleIncomingMessage(sent);
      },
      error: (err) => {
        this.isSending.set(false);
        this.toastService.showError(err.error?.detail || err.error?.message || 'Unable to send message.', 'Error');
      }
    });
  }

  toggleMessageMenu(messageId: string): void {
    this.activeMessageMenuId.update(cur => cur === messageId ? null : messageId);
  }

  startReply(msg: ChatMessageDto): void {
    this.editingMessage.set(null);
    this.replyingTo.set(msg);
    this.activeMessageMenuId.set(null);
  }

  startEdit(msg: ChatMessageDto): void {
    this.replyingTo.set(null);
    this.clearStagedFiles();
    this.editingMessage.set(msg);
    this.draftMessage.set(msg.content);
    this.activeMessageMenuId.set(null);
  }

  cancelEdit(): void {
    this.editingMessage.set(null);
    this.draftMessage.set('');
  }

  onReactToMessage(msg: ChatMessageDto, emoji: string): void {
    this.activeMessageMenuId.set(null);
    this.chatService.reactToMessage(msg.id, emoji).subscribe({
      next: (updated) => this.handleMessageUpdated(updated, true),
      error: () => this.toastService.showError('Unable to save reaction.', 'Error')
    });
  }

  onToggleStar(msg: ChatMessageDto): void {
    this.activeMessageMenuId.set(null);
    this.chatService.toggleStarMessage(msg.id).subscribe({
      next: (res) => {
        this.messages.update(list => list.map(m => m.id === msg.id ? { ...m, isStarred: res.isStarred } : m));
        this.toastService.showSuccess(res.isStarred ? 'Added to Starred Messages' : 'Removed from Starred', 'Saved');
      },
      error: () => this.toastService.showError('Unable to update star status.', 'Error')
    });
  }

  async onDeleteMessage(msg: ChatMessageDto): Promise<void> {
    this.activeMessageMenuId.set(null);
    const confirmed = await this.confirmService.confirm({
      title: 'Delete Message',
      message: 'Delete this message for everyone in this chat?',
      confirmText: 'Delete for Everyone',
      cancelText: 'Cancel'
    });
    if (!confirmed) return;

    this.chatService.deleteMessage(msg.id).subscribe({
      next: (updated) => this.handleMessageUpdated(updated, true),
      error: (err) => this.toastService.showError(err.error?.detail || err.error?.message || 'Unable to delete message.', 'Error')
    });
  }

  openForwardModal(msg: ChatMessageDto): void {
    this.activeMessageMenuId.set(null);
    this.forwardingMessage.set(msg);
    this.forwardTargetIds.set([]);
    this.modalMode.set('forward');
  }

  toggleForwardTarget(conversationId: string): void {
    this.forwardTargetIds.update(ids =>
      ids.includes(conversationId) ? ids.filter(id => id !== conversationId) : [...ids, conversationId]
    );
  }

  submitForward(): void {
    const msg = this.forwardingMessage();
    const targets = this.forwardTargetIds();
    if (!msg || targets.length === 0 || this.isSubmittingModal()) return;

    this.isSubmittingModal.set(true);
    this.chatService.forwardMessage(msg.id, targets).subscribe({
      next: (created) => {
        this.isSubmittingModal.set(false);
        this.closeModal();
        created.forEach(c => this.handleIncomingMessage(c));
        this.toastService.showSuccess(`Forwarded to ${targets.length} chat(s)!`, 'Forwarded');
      },
      error: (err) => {
        this.isSubmittingModal.set(false);
        this.toastService.showError(err.error?.detail || err.error?.message || 'Unable to forward message.', 'Error');
      }
    });
  }

  insertEmoji(emoji: string): void {
    this.draftMessage.update(cur => cur + emoji);
    this.showEmojiPicker.set(false);
  }

  toggleThreadSearch(): void {
    const next = !this.showThreadSearch();
    this.showThreadSearch.set(next);
    if (!next) this.threadSearch.set('');
  }

  async startVoiceRecording(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      this.toastService.showError('Voice recording is not supported in this browser.', 'Unsupported');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = preferredTypes.find(t => MediaRecorder.isTypeSupported(t)) || '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      this.audioChunks = [];
      this.sendVoiceAfterStop = false;
      this.mediaRecorder = recorder;

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          this.audioChunks.push(evt.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        clearInterval(this.recordTimer);
        this.isRecordingVoice.set(false);

        const shouldSend = this.sendVoiceAfterStop;
        const chunks = this.audioChunks;
        this.audioChunks = [];
        this.mediaRecorder = null;

        if (!shouldSend || chunks.length === 0) return;

        const actualMime = recorder.mimeType || 'audio/webm';
        const ext = actualMime.includes('mp4') ? 'm4a' : actualMime.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(chunks, { type: actualMime });
        const voiceFile = new File([blob], `voice-note-${Date.now()}.${ext}`, { type: actualMime });
        const conv = this.activeConversation();
        if (!conv) return;

        const replyId = this.replyingTo()?.id || null;
        this.isSending.set(true);
        this.chatService.sendAttachments(conv.id, [voiceFile], [voiceFile.name], undefined, false, undefined, replyId).subscribe({
          next: (event) => {
            if (event.type === HttpEventType.Response && event.body) {
              this.isSending.set(false);
              this.replyingTo.set(null);
              this.handleIncomingMessage(event.body);
            }
          },
          error: (err) => {
            this.isSending.set(false);
            this.toastService.showError(err.error?.detail || err.error?.message || 'Unable to send voice note.', 'Error');
          }
        });
      };

      this.recordingSeconds.set(0);
      this.isRecordingVoice.set(true);
      recorder.start(250);
      this.recordTimer = setInterval(() => {
        this.recordingSeconds.update(s => s + 1);
      }, 1000);
    } catch {
      this.toastService.showError('Microphone access was denied.', 'Microphone Blocked');
    }
  }

  cancelVoiceRecording(): void {
    this.sendVoiceAfterStop = false;
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      this.mediaRecorder.stop();
    } else {
      clearInterval(this.recordTimer);
      this.isRecordingVoice.set(false);
    }
  }

  sendVoiceRecording(): void {
    if (!this.mediaRecorder || this.mediaRecorder.state === 'inactive') return;
    this.sendVoiceAfterStop = true;
    this.mediaRecorder.stop();
  }

  onMessagesScroll(): void {
    // Kept lightweight for future pagination/scroll FAB if needed
  }

  scrollToMessage(messageId: string): void {
    const el = document.getElementById(`chat-msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      this.highlightedMessageId.set(messageId);
      clearTimeout(this.highlightTimeout);
      this.highlightTimeout = setTimeout(() => this.highlightedMessageId.set(null), 1600);
    }
  }

  getGroupedReactions(msg: ChatMessageDto): ReactionGroup[] {
    const list = msg.reactions ?? [];
    if (list.length === 0) return [];
    const myId = this.authService.currentUser()?.id;
    const grouped = new Map<string, { emoji: string; count: number; reactedByMe: boolean; names: string[] }>();
    for (const r of list) {
      let item = grouped.get(r.emoji);
      if (!item) {
        item = { emoji: r.emoji, count: 0, reactedByMe: false, names: [] };
        grouped.set(r.emoji, item);
      }
      item.count++;
      if (r.userId === myId) item.reactedByMe = true;
      item.names.push(r.userName);
    }
    return Array.from(grouped.values()).map(g => ({
      emoji: g.emoji,
      count: g.count,
      reactedByMe: g.reactedByMe,
      usersLabel: g.names.join(', ')
    }));
  }

  shouldShowDateDivider(index: number): boolean {
    const list = this.visibleMessages();
    if (index === 0) return true;
    const prevDate = new Date(list[index - 1].sentAtUtc).toDateString();
    const curDate = new Date(list[index].sentAtUtc).toDateString();
    return prevDate !== curDate;
  }

  formatDateDivider(utcIso: string): string {
    const d = new Date(utcIso);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return 'Today';
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }

  getConversationSubtitle(conv: ChatConversationDto): string {
    const typing = this.typingLabel();
    if (typing) return typing;
    if (conv.isGroup) {
      const onlineCount = conv.members.filter(m => m.isOnline && m.userId !== this.authService.currentUser()?.id).length;
      return onlineCount > 0 ? `${conv.memberCount} members • ${onlineCount} online` : `${conv.memberCount} members`;
    }
    if (conv.isPeerOnline) return 'Online';
    if (conv.peerLastSeenAtUtc) {
      const d = new Date(conv.peerLastSeenAtUtc);
      return `Last seen ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    }
    return 'Direct Student Chat';
  }

  isMessageRead(msg: ChatMessageDto, conv: ChatConversationDto): boolean {
    if (!conv.allOthersReadUpToUtc) return false;
    return new Date(conv.allOthersReadUpToUtc).getTime() >= new Date(msg.sentAtUtc).getTime();
  }

  getReplyPreviewText(msg: ChatMessageDto): string {
    if (msg.isDeleted) return 'This message was deleted';
    if (msg.content) return msg.content;
    const att = msg.attachments?.[0];
    if (!att) return '';
    if (att.kind === 'Image') return 'Photo';
    if (att.kind === 'Audio') return 'Voice note';
    if (att.kind === 'FolderArchive') return `Folder: ${att.fileName}`;
    return att.fileName;
  }

  formatDuration(seconds: number): string {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  onImagesSelected(event: Event): void {
    this.stageSelection(event, false);
  }

  onFilesSelected(event: Event): void {
    this.stageSelection(event, false);
  }

  onFolderSelected(event: Event): void {
    this.stageSelection(event, true);
  }

  private stageSelection(event: Event, asFolder: boolean): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;

    const picked = Array.from(input.files);
    input.value = '';

    const totalSize = picked.reduce((sum, f) => sum + f.size, 0);
    if (totalSize > 15 * 1024 * 1024) {
      this.toastService.showError('Total selected upload size exceeds the 15 MB limit.', 'Too Large');
      return;
    }

    const relPaths = picked.map(f => (f as any).webkitRelativePath || f.name);
    let folderName = '';
    if (asFolder && relPaths[0]?.includes('/')) {
      folderName = relPaths[0].split('/')[0];
    } else if (asFolder) {
      folderName = 'SharedFolder';
    }

    this.stagedFiles.set(picked);
    this.stagedRelativePaths.set(relPaths);
    this.stagedAsFolder.set(asFolder);
    this.stagedFolderName.set(folderName);
  }

  clearStagedFiles(): void {
    this.stagedFiles.set([]);
    this.stagedRelativePaths.set([]);
    this.stagedAsFolder.set(false);
    this.stagedFolderName.set('');
    this.uploadProgress.set(null);
  }

  downloadAttachment(att: ChatAttachmentDto): void {
    if (this.downloadingId() === att.id) return;
    this.downloadingId.set(att.id);
    this.chatService.downloadAttachment(att.id).subscribe({
      next: (blob) => {
        this.downloadingId.set(null);
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = att.fileName;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: () => {
        this.downloadingId.set(null);
        this.toastService.showError('Unable to download attachment.', 'Download Failed');
      }
    });
  }

  openImageLightbox(att: ChatAttachmentDto, src: string): void {
    this.lightboxImage.set({ att, src });
  }

  preloadSingleAttachment(attachmentId: string): void {
    if (this.attachmentBlobUrls()[attachmentId]) return;
    this.chatService.downloadAttachment(attachmentId).subscribe({
      next: (blob) => {
        const objUrl = URL.createObjectURL(blob);
        this.attachmentBlobUrls.update(map => ({ ...map, [attachmentId]: objUrl }));
      },
      error: () => {}
    });
  }

  private preloadMessageAttachments(msgs: ChatMessageDto[]): void {
    const existing = this.attachmentBlobUrls();
    for (const msg of msgs) {
      for (const att of msg.attachments ?? []) {
        if ((att.kind === 'Image' || att.kind === 'Audio') && !existing[att.id]) {
          this.preloadSingleAttachment(att.id);
        }
      }
    }
  }

  formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  private handleIncomingMessage(msg: ChatMessageDto): void {
    this.preloadMessageAttachments([msg]);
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
      const firstAtt = msg.attachments?.[0];
      const preview = msg.isDeleted
        ? 'This message was deleted'
        : msg.content || (firstAtt
          ? (firstAtt.kind === 'Image' ? 'Photo'
            : firstAtt.kind === 'Audio' ? 'Voice note'
            : firstAtt.kind === 'FolderArchive' ? `Folder: ${firstAtt.fileName}` : firstAtt.fileName)
          : '');
      const updated: ChatConversationDto = {
        ...existing,
        lastMessagePreview: preview,
        lastMessageSenderName: msg.senderName,
        lastMessageAtUtc: msg.sentAtUtc,
        unreadCount: isCurrentOpen || isSelf ? 0 : existing.unreadCount + 1
      };
      return [updated, ...list.filter(c => c.id !== msg.conversationId)];
    });
  }

  private handleMessageUpdated(updated: ChatMessageDto, preserveStarFromResponse: boolean = false): void {
    this.messages.update(list =>
      list.map(m => m.id === updated.id
        ? { ...updated, isStarred: preserveStarFromResponse ? updated.isStarred : m.isStarred }
        : m)
    );
    if (updated.isDeleted) {
      this.conversations.update(list =>
        list.map(c => c.id === updated.conversationId && c.lastMessageSenderName === updated.senderName
          ? { ...c, lastMessagePreview: 'This message was deleted' }
          : c)
      );
    }
  }

  private handleConversationRead(evt: ConversationReadEventDto): void {
    const myId = this.authService.currentUser()?.id;
    if (evt.readerUserId === myId) return;

    const patchConv = (c: ChatConversationDto): ChatConversationDto => {
      if (c.id !== evt.conversationId) return c;
      const updatedMembers = c.members.map(m =>
        m.userId === evt.readerUserId ? { ...m, lastReadAtUtc: evt.readAtUtc } : m
      );
      const otherMembers = updatedMembers.filter(m => m.userId !== myId);
      let allOthersReadUpToUtc: string | null | undefined = c.allOthersReadUpToUtc;
      if (otherMembers.length > 0 && otherMembers.every(m => !!m.lastReadAtUtc)) {
        const minTs = Math.min(...otherMembers.map(m => new Date(m.lastReadAtUtc!).getTime()));
        allOthersReadUpToUtc = new Date(minTs).toISOString();
      }
      return { ...c, members: updatedMembers, allOthersReadUpToUtc };
    };

    this.conversations.update(list => list.map(patchConv));
    const cur = this.activeConversation();
    if (cur && cur.id === evt.conversationId) {
      this.activeConversation.set(patchConv(cur));
    }
  }

  private handlePresenceChanged(evt: PresenceEventDto): void {
    this.peers.update(list => list.map(p =>
      p.id === evt.userId ? { ...p, isOnline: evt.isOnline, lastSeenAtUtc: evt.lastSeenAtUtc } : p
    ));

    const patchConv = (c: ChatConversationDto): ChatConversationDto => {
      const updatedMembers = c.members.map(m =>
        m.userId === evt.userId ? { ...m, isOnline: evt.isOnline, lastSeenAtUtc: evt.lastSeenAtUtc } : m
      );
      const isPeerMatch = !c.isGroup && (c.peerUserId === evt.userId || c.members.some(m => m.userId === evt.userId));
      return {
        ...c,
        isPeerOnline: isPeerMatch ? evt.isOnline : c.isPeerOnline,
        peerLastSeenAtUtc: isPeerMatch ? evt.lastSeenAtUtc : c.peerLastSeenAtUtc,
        members: updatedMembers
      };
    };

    this.conversations.update(list => list.map(patchConv));
    const cur = this.activeConversation();
    if (cur) {
      this.activeConversation.set(patchConv(cur));
    }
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
    const cur = this.activeConversation();
    this.editGroupTitle.set(cur?.title || '');
    this.selectedPeerIds.set([]);
    this.peerSearch.set('');
    this.modalMode.set('members');
    this.loadPeers();
  }

  closeModal(): void {
    this.modalMode.set('none');
    this.forwardingMessage.set(null);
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

  saveGroupTitle(conversationId: string): void {
    const title = this.editGroupTitle().trim();
    if (!title || this.isSubmittingModal()) return;

    this.isSubmittingModal.set(true);
    this.chatService.updateGroupTitle(conversationId, title).subscribe({
      next: (updated) => {
        this.isSubmittingModal.set(false);
        this.upsertConversation(updated);
        if (this.activeConversation()?.id === updated.id) {
          this.activeConversation.set(updated);
        }
        this.toastService.showSuccess('Group name updated!', 'Saved');
      },
      error: (err) => {
        this.isSubmittingModal.set(false);
        this.toastService.showError(err.error?.detail || err.error?.message || 'Unable to update group name.', 'Error');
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

  onMyAvatarSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0 || this.isUpdatingMyAvatar()) return;
    const file = input.files[0];
    input.value = '';

    if (file.size > 2 * 1024 * 1024) {
      this.toastService.showError('Profile photo must be under 2 MB.', 'Too Large');
      return;
    }

    this.isUpdatingMyAvatar.set(true);
    this.profileService.uploadPhoto(file).subscribe({
      next: (res) => {
        this.isUpdatingMyAvatar.set(false);
        this.authService.updateCurrentUser({ profileImageUrl: res.profileImageUrl });
        this.toastService.showSuccess('Your profile picture has been updated!', 'Saved');
      },
      error: (err) => {
        this.isUpdatingMyAvatar.set(false);
        this.toastService.showError(err.error?.detail || err.error?.message || 'Unable to update profile picture.', 'Error');
      }
    });
  }

  onRemoveMyAvatar(): void {
    if (this.isUpdatingMyAvatar()) return;
    this.isUpdatingMyAvatar.set(true);
    this.profileService.deletePhoto().subscribe({
      next: () => {
        this.isUpdatingMyAvatar.set(false);
        this.authService.updateCurrentUser({ profileImageUrl: null });
        this.toastService.showSuccess('Profile picture removed.', 'Removed');
      },
      error: (err) => {
        this.isUpdatingMyAvatar.set(false);
        this.toastService.showError(err.error?.detail || err.error?.message || 'Unable to remove profile picture.', 'Error');
      }
    });
  }

  onGroupAvatarSelected(event: Event, conv: ChatConversationDto): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0 || this.isUpdatingGroupAvatar()) return;
    const file = input.files[0];
    input.value = '';

    if (file.size > 2 * 1024 * 1024) {
      this.toastService.showError('Group picture must be under 2 MB.', 'Too Large');
      return;
    }

    this.isUpdatingGroupAvatar.set(true);
    this.chatService.uploadGroupAvatar(conv.id, file).subscribe({
      next: (updated) => {
        this.isUpdatingGroupAvatar.set(false);
        this.upsertConversation(updated);
        if (this.activeConversation()?.id === updated.id) {
          this.activeConversation.set(updated);
        }
        this.toastService.showSuccess('Group picture updated!', 'Saved');
      },
      error: (err) => {
        this.isUpdatingGroupAvatar.set(false);
        this.toastService.showError(err.error?.detail || err.error?.message || 'Unable to update group picture.', 'Error');
      }
    });
  }

  onRemoveGroupAvatar(conv: ChatConversationDto): void {
    if (this.isUpdatingGroupAvatar()) return;
    this.isUpdatingGroupAvatar.set(true);
    this.chatService.removeGroupAvatar(conv.id).subscribe({
      next: (updated) => {
        this.isUpdatingGroupAvatar.set(false);
        this.upsertConversation(updated);
        if (this.activeConversation()?.id === updated.id) {
          this.activeConversation.set(updated);
        }
        this.toastService.showSuccess('Group picture removed.', 'Removed');
      },
      error: (err) => {
        this.isUpdatingGroupAvatar.set(false);
        this.toastService.showError(err.error?.detail || err.error?.message || 'Unable to remove group picture.', 'Error');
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
