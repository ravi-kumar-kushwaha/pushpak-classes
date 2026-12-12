import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, RouterLink, RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-public-layout',
  standalone: true,
  imports: [CommonModule, RouterModule, RouterLink, RouterOutlet],
  template: `
    <div class="min-vh-100 d-flex flex-column justify-content-between public-canvas position-relative overflow-hidden">
      <!-- Floating Ambient Orbs -->
      <div class="ambient-orb orb-1" aria-hidden="true"></div>
      <div class="ambient-orb orb-2" aria-hidden="true"></div>

      <!-- Public Header -->
      <nav class="navbar navbar-expand-lg navbar-dark glass-navbar sticky-top py-2 py-md-3 px-2 px-sm-0">
        <div class="container">
          <a class="navbar-brand d-flex align-items-center gap-2 fw-bold fs-5 fs-md-4" routerLink="/">
            <span class="brand-logo-box brand-gradient d-inline-flex align-items-center justify-content-center rounded-3 shadow-sm">
              <i class="bi bi-mortarboard-fill fs-5 text-warning"></i>
            </span>
            <span class="text-white">PushpakClasses</span>
          </a>
          <span class="badge bg-white bg-opacity-10 text-white border border-white border-opacity-10 d-none d-md-inline-flex align-items-center gap-2 px-3 py-2">
            <span class="live-dot"></span>
            <span>Timed Examination Portal</span>
          </span>
        </div>
      </nav>

      <!-- Main Content Container -->
      <div class="container my-auto py-4 py-md-5 px-3 position-relative auth-stage" style="z-index: 1;">
        <div class="row justify-content-center">
          <div class="col-12 col-sm-10 col-md-8 col-lg-5">
            <router-outlet></router-outlet>
          </div>
        </div>
      </div>

      <!-- Public Footer -->
      <footer class="bg-white bg-opacity-75 border-top py-3 text-center text-muted small backdrop-blur position-relative" style="z-index: 1;">
        <div class="container">
          <div>© 2026 PushpakClasses. All rights reserved. Server-authoritative timed examinations.</div>
        </div>
      </footer>
    </div>
  `,
  styles: [`
    .public-canvas {
      background: linear-gradient(180deg, #f8fafc 0%, #eef2ff 100%);
    }
    .ambient-orb {
      position: absolute;
      border-radius: 50%;
      filter: blur(55px);
      pointer-events: none;
      z-index: 0;
    }
    .orb-1 {
      width: 340px;
      height: 340px;
      top: 6%;
      left: -6%;
      background: rgba(79, 70, 229, 0.16);
      animation: orbDriftA 11s ease-in-out infinite;
    }
    .orb-2 {
      width: 360px;
      height: 360px;
      bottom: 4%;
      right: -8%;
      background: rgba(14, 165, 233, 0.14);
      animation: orbDriftB 13s ease-in-out infinite;
    }
    .auth-stage {
      animation: authCardIn 0.42s cubic-bezier(0.22, 1, 0.36, 1);
    }
    @keyframes orbDriftA {
      0%, 100% { transform: translate(0, 0) scale(1); }
      50% { transform: translate(35px, 25px) scale(1.08); }
    }
    @keyframes orbDriftB {
      0%, 100% { transform: translate(0, 0) scale(1); }
      50% { transform: translate(-30px, -25px) scale(1.1); }
    }
    @keyframes authCardIn {
      from { opacity: 0; transform: translateY(16px) scale(0.98); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    .brand-logo-box {
      width: 34px;
      height: 34px;
      transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .navbar-brand:hover .brand-logo-box {
      transform: rotate(-6deg) scale(1.06);
    }
    .backdrop-blur {
      backdrop-filter: blur(10px);
    }
  `]
})
export class PublicLayoutComponent {}
