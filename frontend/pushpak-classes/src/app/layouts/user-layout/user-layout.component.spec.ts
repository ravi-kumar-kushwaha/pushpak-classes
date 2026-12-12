import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { UserLayoutComponent } from './user-layout.component';
import { AuthService } from '../../core/services/auth.service';
import { ProfileService } from '../../core/services/profile.service';
import { TimeService } from '../../core/services/time.service';
import { UserDto } from '../../core/models/user.models';
import { environment } from '../../../environments/environment';

describe('UserLayoutComponent', () => {
  let fixture: ComponentFixture<UserLayoutComponent>;
  let component: UserLayoutComponent;
  let currentUserSignal = signal<UserDto | null>(null);
  let authServiceMock: {
    currentUser: typeof currentUserSignal;
    isAuthenticated: ReturnType<typeof vi.fn>;
    updateCurrentUser: (partial: Partial<UserDto>) => void;
    logout: ReturnType<typeof vi.fn>;
  };
  let profileServiceMock: { getProfile: ReturnType<typeof vi.fn> };

  const baseUser: UserDto = {
    id: 'user-1',
    fullName: 'Ravi Kumar',
    email: 'ravi@example.com',
    role: 'User',
    isActive: true,
    isEmailVerified: true,
    profileImageUrl: '/api/me/photo/user-1?v=123',
    createdAtUtc: new Date().toISOString()
  };

  beforeEach(async () => {
    currentUserSignal = signal<UserDto | null>(baseUser);
    authServiceMock = {
      currentUser: currentUserSignal,
      isAuthenticated: vi.fn().mockReturnValue(true),
      updateCurrentUser: (partial: Partial<UserDto>) => {
        const cur = currentUserSignal();
        if (cur) currentUserSignal.set({ ...cur, ...partial });
      },
      logout: vi.fn()
    };
    profileServiceMock = {
      getProfile: vi.fn().mockReturnValue(of(baseUser))
    };

    await TestBed.configureTestingModule({
      imports: [UserLayoutComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: authServiceMock },
        { provide: ProfileService, useValue: profileServiceMock },
        { provide: TimeService, useValue: { currentTimeUtc: signal(new Date().toISOString()) } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(UserLayoutComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('resolves header avatar against configured environment.apiUrl instead of hardcoded localhost', () => {
    const expectedBase = environment.apiUrl.replace(/\/api\/?$/, '');
    const img: HTMLImageElement | null = fixture.nativeElement.querySelector('img[alt="Avatar"]');

    expect(img).toBeTruthy();
    expect(img!.getAttribute('src')).toBe(`${expectedBase}/api/me/photo/user-1?v=123`);
  });

  it('reverts header avatar to initials on image load error and shows newly uploaded photo', () => {
    const failedUrl = component.avatarUrl()!;
    component.onAvatarError(failedUrl);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('img[alt="Avatar"]')).toBeNull();
    expect(component.userInitials()).toBe('RK');

    authServiceMock.updateCurrentUser({ profileImageUrl: '/api/me/photo/user-1?v=999' });
    fixture.detectChanges();

    const expectedBase = environment.apiUrl.replace(/\/api\/?$/, '');
    const updatedImg: HTMLImageElement | null = fixture.nativeElement.querySelector('img[alt="Avatar"]');
    expect(updatedImg).toBeTruthy();
    expect(updatedImg!.getAttribute('src')).toBe(`${expectedBase}/api/me/photo/user-1?v=999`);
  });
});
