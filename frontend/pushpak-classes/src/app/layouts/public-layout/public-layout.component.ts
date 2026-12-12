import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, RouterLink, RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-public-layout',
  standalone: true,
  imports: [CommonModule, RouterModule, RouterLink, RouterOutlet],
  template: `
    <div class="min-vh-100 d-flex flex-column justify-content-between public-canvas">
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
      <div class="container my-auto py-4 py-md-5 px-3 position-relative" style="z-index: 1;">
        <div class="row justify-content-center">
          <div class="col-12 col-sm-10 col-md-8 col-lg-5">
            <router-outlet></router-outlet>
          </div>
        </div>
      </div>

      <!-- Public Footer -->
      <footer class="bg-white bg-opacity-75 border-top py-3 text-center text-muted small backdrop-blur">
        <div class="container">
          <div>© 2026 PushpakClasses. All rights reserved. Server-authoritative timed examinations.</div>
        </div>
      </footer>
    </div>
  `,
  styles: [`
    .public-canvas {
      background:
        radial-gradient(circle at 15% 15%, rgba(79, 70, 229, 0.14) 0%, transparent 42%),
        radial-gradient(circle at 85% 80%, rgba(14, 165, 233, 0.12) 0%, transparent 45%),
        linear-gradient(180deg, #f8fafc 0%, #eef2ff 100%);
    }
    .brand-logo-box {
      width: 34px;
      height: 34px;
    }
    .backdrop-blur {
      backdrop-filter: blur(10px);
    }
  `]
})
export class PublicLayoutComponent {}
