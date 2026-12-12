import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { AdminLayoutComponent } from './admin-layout.component';
import { AuthService } from '../../core/services/auth.service';
import { ProfileService } from '../../core/services/profile.service';
import { TimeService } from '../../core/services/time.service';
import { UserDto } from '../../core/models/user.models';
import { environment } from '../../../environments/environment';

describe('AdminLayoutComponent', () => {
  let fixture: ComponentFixture<AdminLayoutComponent>;
  let component: AdminLayoutComponent;
  let currentUserSignal = signal<UserDto | null>(null);
  let authServiceMock: {
    currentUser: typeof currentUserSignal;
    isAuthenticated: ReturnType<typeof vi.fn>;
    updateCurrentUser: (partial: Partial<UserDto>) => void;
    logout: ReturnType<typeof vi.fn>;
  };

  const adminUser: UserDto = {
    id: 'admin-1',
    fullName: 'Pushpak Admin',
    email: 'admin@pushpakclasses.com',
    role: 'Admin',
    isActive: true,
    isEmailVerified: true,
    profileImageUrl: '/api/me/photo/admin-1?v=555',
    createdAtUtc: new Date().toISOString()
  };

  beforeEach(async () => {
    currentUserSignal = signal<UserDto | null>(adminUser);
    authServiceMock = {
      currentUser: currentUserSignal,
      isAuthenticated: vi.fn().mockReturnValue(true),
      updateCurrentUser: (partial: Partial<UserDto>) => {
        const cur = currentUserSignal();
        if (cur) currentUserSignal.set({ ...cur, ...partial });
      },
      logout: vi.fn()
    };

    await TestBed.configureTestingModule({
      imports: [AdminLayoutComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: authServiceMock },
        { provide: ProfileService, useValue: { getProfile: vi.fn().mockReturnValue(of(adminUser)) } },
        { provide: TimeService, useValue: { currentTimeUtc: signal(new Date().toISOString()) } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(AdminLayoutComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('includes My Profile links in admin dropdown and sidebar pointing to /admin/profile', () => {
    const links = Array.from(fixture.nativeElement.querySelectorAll('a[href="/admin/profile"]'));
    expect(links.length).toBeGreaterThanOrEqual(2);
  });

  it('renders resolved admin profile photo in top header bar', () => {
    const expectedBase = environment.apiUrl.replace(/\/api\/?$/, '');
    const img: HTMLImageElement | null = fixture.nativeElement.querySelector('img[alt="Avatar"]');

    expect(img).toBeTruthy();
    expect(img!.getAttribute('src')).toBe(`${expectedBase}/api/me/photo/admin-1?v=555`);
  });
});
