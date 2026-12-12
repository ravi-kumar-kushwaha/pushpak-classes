import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToastService } from '../../../core/services/toast.service';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="toast-container position-fixed top-0 end-0 p-3" style="z-index: 2000;">
      @for (toast of toastService.toasts(); track toast.id) {
        <div 
          class="toast show shadow-lg border-0 mb-2" 
          [ngClass]="'bg-' + toast.type + ' text-white'" 
          role="alert" 
          aria-live="assertive" 
          aria-atomic="true">
          <div class="toast-header" [ngClass]="'bg-' + toast.type + ' text-white border-bottom-0'">
            <i class="bi me-2" [ngClass]="getIcon(toast.type)"></i>
            <strong class="me-auto">{{ toast.title }}</strong>
            <button 
              type="button" 
              class="btn-close btn-close-white" 
              (click)="toastService.remove(toast.id)" 
              aria-label="Close"></button>
          </div>
          <div class="toast-body pt-0">
            {{ toast.message }}
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    .toast {
      min-width: min(280px, calc(100vw - 1.5rem));
      max-width: min(420px, calc(100vw - 1.5rem));
      width: 100%;
      border-radius: 0.875rem;
      animation: toastSlideIn 0.32s cubic-bezier(0.22, 1, 0.36, 1);
    }
    @keyframes toastSlideIn {
      from { opacity: 0; transform: translateX(28px) scale(0.95); }
      to { opacity: 1; transform: translateX(0) scale(1); }
    }
  `]
})
export class ToastContainerComponent {
  toastService = inject(ToastService);

  getIcon(type: string): string {
    switch (type) {
      case 'success': return 'bi-check-circle-fill';
      case 'danger': return 'bi-exclamation-triangle-fill';
      case 'warning': return 'bi-exclamation-circle-fill';
      case 'info': return 'bi-info-circle-fill';
      default: return 'bi-bell-fill';
    }
  }
}
