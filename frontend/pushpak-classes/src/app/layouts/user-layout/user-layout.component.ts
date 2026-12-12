import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ProfileService } from '../../core/services/profile.service';
import { TimeService } from '../../core/services/time.service';
import { extractInitials, resolveBackendAssetUrl } from '../../core/utils/url.utils';

@Component({
  selector: 'app-user-layout',
  standalone: true,
  imports: [CommonModule, RouterModule, RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <div class="d-flex flex-column min-vh-100">
      <!-- Top Navigation Bar -->
      <nav class="navbar navbar-expand-lg navbar-dark glass-navbar sticky-top shadow-sm px-2 px-md-3" style="z-index: 1050;">
        <div class="container-fluid px-1 px-sm-2 flex-nowrap">
          <button 
            class="btn btn-outline-light btn-sm me-2 me-md-3 d-lg-none flex-shrink-0 px-2 border-white border-opacity-25" 
            type="button" 
            aria-label="Toggle navigation"
            (click)="toggleSidebar()">
            <i class="bi fs-5" [ngClass]="isSidebarOpen ? 'bi-x-lg' : 'bi-list'"></i>
          </button>

          <a class="navbar-brand d-flex align-items-center gap-2 fw-bold me-1 me-sm-2" routerLink="/user/dashboard">
            <span class="brand-logo-box brand-gradient d-inline-flex align-items-center justify-content-center rounded-3 shadow-sm flex-shrink-0">
              <i class="bi bi-mortarboard-fill text-warning"></i>
            </span>
            <span class="brand-title">PushpakClasses</span>
          </a>

          <!-- Server Authoritative UTC Clock Display -->
          <div class="ms-auto me-1 me-sm-2 me-md-3 d-flex align-items-center text-white-50 small bg-white bg-opacity-10 border border-white border-opacity-10 px-2 px-md-3 py-1 rounded-pill flex-shrink-0">
            <span class="live-dot me-1 me-sm-2"></span>
            <span class="d-none d-sm-inline me-1">UTC:</span>
            <span class="text-white fw-semibold font-monospace clock-text">
              {{ timeService.currentTimeUtc() | date:'HH:mm:ss':'UTC' }}
            </span>
          </div>

          <!-- User Menu Dropdown -->
          <div class="dropdown flex-shrink-0">
            <button 
              class="btn btn-dark bg-transparent dropdown-toggle d-flex align-items-center gap-2 border-0 px-1 px-sm-2" 
              type="button" 
              data-bs-toggle="dropdown" 
              aria-expanded="false">
              <div class="avatar-circle overflow-hidden brand-gradient text-white fw-bold ring-avatar">
                @if (avatarUrl(); as src) {
                  <img 
                    [src]="src" 
                    alt="Avatar" 
                    class="w-100 h-100 object-fit-cover" 
                    (error)="onAvatarError(src)" />
                } @else {
                  {{ userInitials() }}
                }
              </div>
              <span class="d-none d-md-inline text-white">{{ authService.currentUser()?.fullName }}</span>
            </button>
            <ul class="dropdown-menu dropdown-menu-end shadow border-0 mt-2">
              <li class="px-3 py-2 border-bottom">
                <div class="fw-bold">{{ authService.currentUser()?.fullName }}</div>
                <div class="text-muted small text-truncate" style="max-width: 200px;">
                  {{ authService.currentUser()?.email }}
                </div>
                <span class="badge bg-primary-subtle text-primary mt-1">Student</span>
              </li>
              <li>
                <a class="dropdown-item py-2" routerLink="/user/dashboard" (click)="closeSidebar()">
                  <i class="bi bi-speedometer2 me-2"></i> Dashboard
                </a>
              </li>
              <li>
                <a class="dropdown-item py-2" routerLink="/user/profile" (click)="closeSidebar()">
                  <i class="bi bi-person me-2"></i> My Profile
                </a>
              </li>
              <li>
                <hr class="dropdown-divider">
              </li>
              <li>
                <button class="dropdown-item py-2 text-danger" (click)="onLogout()">
                  <i class="bi bi-box-arrow-right me-2"></i> Logout
                </button>
              </li>
            </ul>
          </div>
        </div>
      </nav>

      <!-- Mobile Backdrop -->
      @if (isSidebarOpen) {
        <div class="sidebar-backdrop d-lg-none" (click)="closeSidebar()"></div>
      }

      <!-- App Body Layout -->
      <div class="container-fluid flex-grow-1 p-0 d-flex flex-column">
        <div class="row g-0 flex-grow-1">
          <!-- Sidebar -->
          <aside 
            class="col-lg-2 bg-white border-end py-3 px-2 px-lg-3 sidebar" 
            [class.sidebar-open]="isSidebarOpen">
            <div class="d-flex d-lg-none justify-content-between align-items-center px-2 pb-2 mb-2 border-bottom">
              <span class="small fw-bold text-uppercase text-muted">Navigation</span>
              <button type="button" class="btn-close btn-sm" aria-label="Close" (click)="closeSidebar()"></button>
            </div>
            <div class="d-none d-lg-block px-2 pb-2 mb-1">
              <span class="text-uppercase fw-bold text-muted" style="font-size: 0.68rem; letter-spacing: 0.08em;">Student Portal</span>
            </div>
            <div class="list-group list-group-flush gap-1">
              <a 
                routerLink="/user/dashboard" 
                routerLinkActive="active" 
                [routerLinkActiveOptions]="{ exact: true }"
                (click)="closeSidebar()"
                class="list-group-item list-group-item-action nav-pill-item d-flex align-items-center gap-2 rounded-3 py-2 px-3 border-0">
                <i class="bi bi-speedometer2 fs-5"></i>
                <span>Dashboard</span>
              </a>
              <a 
                routerLink="/user/quizzes" 
                routerLinkActive="active" 
                (click)="closeSidebar()"
                class="list-group-item list-group-item-action nav-pill-item d-flex align-items-center gap-2 rounded-3 py-2 px-3 border-0">
                <i class="bi bi-journal-check fs-5"></i>
                <span>Available Quizzes</span>
              </a>
              <a 
                routerLink="/user/attempts" 
                routerLinkActive="active" 
                (click)="closeSidebar()"
                class="list-group-item list-group-item-action nav-pill-item d-flex align-items-center gap-2 rounded-3 py-2 px-3 border-0">
                <i class="bi bi-clock-history fs-5"></i>
                <span>My Attempts</span>
              </a>
              <a 
                routerLink="/user/chat" 
                routerLinkActive="active" 
                (click)="closeSidebar()"
                class="list-group-item list-group-item-action nav-pill-item d-flex align-items-center gap-2 rounded-3 py-2 px-3 border-0">
                <i class="bi bi-chat-dots fs-5"></i>
                <span>Student Chat</span>
              </a>
              <a 
                routerLink="/user/profile" 
                routerLinkActive="active" 
                (click)="closeSidebar()"
                class="list-group-item list-group-item-action nav-pill-item d-flex align-items-center gap-2 rounded-3 py-2 px-3 border-0">
                <i class="bi bi-person fs-5"></i>
                <span>My Profile</span>
              </a>
            </div>
          </aside>

          <!-- Main Content Area -->
          <main class="col-12 col-lg-10 p-3 p-md-4 flex-grow-1 min-w-0">
            <router-outlet></router-outlet>
          </main>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .brand-logo-box {
      width: 30px;
      height: 30px;
      font-size: 0.95rem;
    }
    .avatar-circle {
      width: 32px;
      height: 32px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 0.85rem;
    }
    .ring-avatar {
      box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.25);
    }
    .nav-pill-item {
      color: #475569;
      font-weight: 500;
      transition: all 0.16s ease;
    }
    .nav-pill-item:hover:not(.active) {
      background-color: #f1f5f9;
      color: #0f172a;
      transform: translateX(2px);
    }
    .list-group-item.active {
      background: linear-gradient(135deg, #4f46e5 0%, #4338ca 100%) !important;
      color: #fff;
      font-weight: 600;
      box-shadow: 0 4px 12px rgba(79, 70, 229, 0.28);
    }
    .sidebar-backdrop {
      position: fixed;
      inset: 0;
      background-color: rgba(15, 23, 42, 0.5);
      backdrop-filter: blur(3px);
      animation: fadeBackdrop 0.2s ease-out;
      z-index: 1040;
    }
    @keyframes fadeBackdrop {
      from { opacity: 0; }
      to { opacity: 1; }
    }
    @media (max-width: 991.98px) {
      .brand-title {
        font-size: 0.95rem;
      }
      .clock-text {
        font-size: 0.72rem;
      }
      .sidebar {
        position: fixed;
        top: 56px;
        left: 0;
        bottom: 0;
        width: 260px;
        max-width: 82vw;
        z-index: 1045;
        overflow-y: auto;
        transform: translateX(-100%);
        transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.28s ease;
      }
      .sidebar.sidebar-open {
        transform: translateX(0);
        box-shadow: 0 0.5rem 2rem rgba(0, 0, 0, 0.2);
      }
    }
    @media (min-width: 992px) {
      .sidebar {
        min-height: calc(100vh - 56px);
      }
    }
  `]
})
export class UserLayoutComponent implements OnInit {
  authService = inject(AuthService);
  timeService = inject(TimeService);
  private profileService = inject(ProfileService);
  private router = inject(Router);

  isSidebarOpen = false;
  private failedAvatarUrl = signal<string | null>(null);

  userInitials = computed(() => extractInitials(this.authService.currentUser()?.fullName, 'U'));

  avatarUrl = computed(() => {
    const resolved = resolveBackendAssetUrl(this.authService.currentUser()?.profileImageUrl);
    return resolved && resolved !== this.failedAvatarUrl() ? resolved : null;
  });

  ngOnInit(): void {
    if (this.authService.isAuthenticated()) {
      this.profileService.getProfile().subscribe({
        next: (profile) => this.authService.updateCurrentUser(profile),
        error: () => {}
      });
    }
  }

  onAvatarError(failedUrl: string): void {
    this.failedAvatarUrl.set(failedUrl);
  }

  toggleSidebar(): void {
    this.isSidebarOpen = !this.isSidebarOpen;
  }

  closeSidebar(): void {
    this.isSidebarOpen = false;
  }

  onLogout(): void {
    this.closeSidebar();
    this.authService.logout();
  }
}
