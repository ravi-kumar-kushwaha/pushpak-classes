import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ProfileService } from '../../core/services/profile.service';
import { TimeService } from '../../core/services/time.service';
import { extractInitials, resolveBackendAssetUrl } from '../../core/utils/url.utils';

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [CommonModule, RouterModule, RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <div class="d-flex flex-column min-vh-100">
      <!-- Admin Top Navbar -->
      <nav class="navbar navbar-expand-lg navbar-dark glass-navbar sticky-top shadow-sm px-2 px-md-3" style="z-index: 1050;">
        <div class="container-fluid px-1 px-sm-2 flex-nowrap">
          <button 
            class="btn btn-outline-light btn-sm me-2 me-md-3 d-lg-none flex-shrink-0 px-2 border-white border-opacity-25" 
            type="button" 
            aria-label="Toggle navigation"
            (click)="toggleSidebar()">
            <i class="bi fs-5" [ngClass]="isSidebarOpen ? 'bi-x-lg' : 'bi-list'"></i>
          </button>

          <a class="navbar-brand d-flex align-items-center gap-2 fw-bold me-1 me-sm-2" routerLink="/admin/dashboard">
            <span class="brand-logo-box brand-gradient d-inline-flex align-items-center justify-content-center rounded-3 shadow-sm flex-shrink-0">
              <i class="bi bi-shield-check text-warning"></i>
            </span>
            <span class="brand-title">PushpakClasses</span>
            <span class="badge bg-danger bg-opacity-75 ms-1 text-uppercase d-none d-sm-inline-block" style="font-size: 0.65rem;">Admin</span>
          </a>

          <!-- Server UTC Clock Display -->
          <div class="ms-auto me-1 me-sm-2 me-md-3 d-flex align-items-center text-white-50 small bg-white bg-opacity-10 border border-white border-opacity-10 px-2 px-md-3 py-1 rounded-pill flex-shrink-0">
            <span class="live-dot me-1 me-sm-2"></span>
            <span class="d-none d-sm-inline me-1">UTC:</span>
            <span class="text-white fw-semibold font-monospace clock-text">
              {{ timeService.currentTimeUtc() | date:'HH:mm:ss':'UTC' }}
            </span>
          </div>

          <!-- Admin Menu Dropdown -->
          <div class="dropdown flex-shrink-0">
            <button 
              class="btn btn-dark bg-transparent dropdown-toggle d-flex align-items-center gap-2 border-0 px-1 px-sm-2" 
              type="button" 
              data-bs-toggle="dropdown" 
              aria-expanded="false">
              <div class="avatar-circle overflow-hidden bg-danger text-white fw-bold ring-avatar">
                @if (avatarUrl(); as src) {
                  <img 
                    [src]="src" 
                    alt="Avatar" 
                    class="w-100 h-100 object-fit-cover" 
                    (error)="onAvatarError(src)" />
                } @else {
                  {{ adminInitials() }}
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
                <span class="badge bg-danger-subtle text-danger mt-1">Administrator</span>
              </li>
              <li>
                <a class="dropdown-item py-2" routerLink="/admin/dashboard" (click)="closeSidebar()">
                  <i class="bi bi-speedometer2 me-2"></i> Dashboard
                </a>
              </li>
              <li>
                <a class="dropdown-item py-2" routerLink="/admin/profile" (click)="closeSidebar()">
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
          <!-- Admin Sidebar -->
          <aside 
            class="col-lg-2 text-white py-3 px-2 px-lg-3 sidebar" 
            [class.sidebar-open]="isSidebarOpen">
            <div class="d-flex d-lg-none justify-content-between align-items-center px-2 pb-2 mb-2 border-bottom border-secondary">
              <span class="small fw-semibold text-uppercase text-white-50">Admin Menu</span>
              <button type="button" class="btn-close btn-close-white btn-sm" aria-label="Close" (click)="closeSidebar()"></button>
            </div>
            <div class="d-none d-lg-block px-2 pb-2 mb-1">
              <span class="text-uppercase fw-bold text-white-50" style="font-size: 0.68rem; letter-spacing: 0.08em;">Administration</span>
            </div>
            <div class="list-group list-group-flush gap-1">
              <a 
                routerLink="/admin/dashboard" 
                routerLinkActive="active" 
                [routerLinkActiveOptions]="{ exact: true }"
                (click)="closeSidebar()"
                class="list-group-item list-group-item-action admin-nav-item d-flex align-items-center gap-2 rounded-3 py-2 px-3 text-white bg-transparent border-0">
                <i class="bi bi-speedometer2 fs-5 text-warning"></i>
                <span>Dashboard</span>
              </a>
              <a 
                routerLink="/admin/quizzes" 
                routerLinkActive="active" 
                (click)="closeSidebar()"
                class="list-group-item list-group-item-action admin-nav-item d-flex align-items-center gap-2 rounded-3 py-2 px-3 text-white bg-transparent border-0">
                <i class="bi bi-journal-text fs-5 text-info"></i>
                <span>Quizzes</span>
              </a>
              <a 
                routerLink="/admin/categories" 
                routerLinkActive="active" 
                (click)="closeSidebar()"
                class="list-group-item list-group-item-action admin-nav-item d-flex align-items-center gap-2 rounded-3 py-2 px-3 text-white bg-transparent border-0">
                <i class="bi bi-tags fs-5 text-success"></i>
                <span>Categories</span>
              </a>
              <a 
                routerLink="/admin/users" 
                routerLinkActive="active" 
                (click)="closeSidebar()"
                class="list-group-item list-group-item-action admin-nav-item d-flex align-items-center gap-2 rounded-3 py-2 px-3 text-white bg-transparent border-0">
                <i class="bi bi-people fs-5 text-primary"></i>
                <span>Users</span>
              </a>
              <a 
                routerLink="/admin/attempts" 
                routerLinkActive="active" 
                (click)="closeSidebar()"
                class="list-group-item list-group-item-action admin-nav-item d-flex align-items-center gap-2 rounded-3 py-2 px-3 text-white bg-transparent border-0">
                <i class="bi bi-clock-history fs-5 text-light"></i>
                <span>Attempts</span>
              </a>
              <a 
                routerLink="/admin/reattempts" 
                routerLinkActive="active" 
                (click)="closeSidebar()"
                class="list-group-item list-group-item-action admin-nav-item d-flex align-items-center gap-2 rounded-3 py-2 px-3 text-white bg-transparent border-0">
                <i class="bi bi-arrow-repeat fs-5 text-warning"></i>
                <span>Reattempts</span>
              </a>
              <a 
                routerLink="/admin/feedback" 
                routerLinkActive="active" 
                (click)="closeSidebar()"
                class="list-group-item list-group-item-action admin-nav-item d-flex align-items-center gap-2 rounded-3 py-2 px-3 text-white bg-transparent border-0">
                <i class="bi bi-chat-heart fs-5 text-info"></i>
                <span>Feedback</span>
              </a>
              <a 
                routerLink="/admin/profile" 
                routerLinkActive="active" 
                (click)="closeSidebar()"
                class="list-group-item list-group-item-action admin-nav-item d-flex align-items-center gap-2 rounded-3 py-2 px-3 text-white bg-transparent border-0">
                <i class="bi bi-person-circle fs-5 text-light"></i>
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
    .admin-nav-item {
      color: rgba(255, 255, 255, 0.78) !important;
      font-weight: 500;
      transition: all 0.16s ease;
    }
    .admin-nav-item:hover:not(.active) {
      background-color: rgba(255, 255, 255, 0.06) !important;
      color: #ffffff !important;
      transform: translateX(2px);
    }
    .list-group-item.active {
      background: linear-gradient(135deg, rgba(79, 70, 229, 0.38) 0%, rgba(99, 102, 241, 0.22) 100%) !important;
      color: #ffffff !important;
      font-weight: 600;
      border-left: 3px solid #f59e0b !important;
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
    }
    .sidebar {
      background-color: #0b1120 !important;
      border-right: 1px solid rgba(255, 255, 255, 0.06);
    }
    .sidebar-backdrop {
      position: fixed;
      inset: 0;
      background-color: rgba(15, 23, 42, 0.55);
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
        box-shadow: 0 0.5rem 2rem rgba(0, 0, 0, 0.35);
      }
    }
    @media (min-width: 992px) {
      .sidebar {
        min-height: calc(100vh - 56px);
      }
    }
  `]
})
export class AdminLayoutComponent implements OnInit {
  authService = inject(AuthService);
  timeService = inject(TimeService);
  private profileService = inject(ProfileService);
  private router = inject(Router);

  isSidebarOpen = false;
  private failedAvatarUrl = signal<string | null>(null);

  adminInitials = computed(() => extractInitials(this.authService.currentUser()?.fullName, 'A'));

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
