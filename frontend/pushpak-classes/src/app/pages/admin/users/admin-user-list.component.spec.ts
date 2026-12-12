import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { AdminUserListComponent } from './admin-user-list.component';
import { AdminService } from '../../../core/services/admin.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { AdminUserDto } from '../../../core/models/admin.models';

describe('AdminUserListComponent', () => {
  let component: AdminUserListComponent;
  let fixture: ComponentFixture<AdminUserListComponent>;
  let adminServiceMock: {
    getUsers: ReturnType<typeof vi.fn>;
    toggleUserStatus: ReturnType<typeof vi.fn>;
    updateUserApproval: ReturnType<typeof vi.fn>;
  };
  let toastServiceMock: { showSuccess: ReturnType<typeof vi.fn>; showError: ReturnType<typeof vi.fn> };

  const pendingStudent: AdminUserDto = {
    id: 'student-1',
    fullName: 'Rohan Mehta',
    email: 'rohan@example.com',
    role: 'User',
    isActive: true,
    isApproved: false,
    isEmailVerified: true,
    createdAtUtc: new Date().toISOString()
  };

  beforeEach(async () => {
    adminServiceMock = {
      getUsers: vi.fn().mockReturnValue(of({
        items: [{ ...pendingStudent }],
        totalCount: 1,
        pageNumber: 1,
        pageSize: 10
      })),
      toggleUserStatus: vi.fn(),
      updateUserApproval: vi.fn().mockReturnValue(of({ ...pendingStudent, isApproved: true }))
    };
    toastServiceMock = {
      showSuccess: vi.fn(),
      showError: vi.fn()
    };

    await TestBed.configureTestingModule({
      imports: [AdminUserListComponent],
      providers: [
        provideRouter([]),
        { provide: AdminService, useValue: adminServiceMock },
        { provide: AuthService, useValue: { currentUser: signal({ id: 'admin-1', role: 'Admin' }) } },
        { provide: ToastService, useValue: toastServiceMock }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(AdminUserListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('displays Pending Approval badge and Approve button for unapproved student', () => {
    const text = fixture.nativeElement.textContent || '';
    expect(text).toContain('Pending Approval');
    expect(text).toContain('Approve');
  });

  it('approves a pending student via AdminService and updates UI state', () => {
    const student = component.users()[0];
    component.toggleApproval(student);
    fixture.detectChanges();

    expect(adminServiceMock.updateUserApproval).toHaveBeenCalledWith('student-1', true);
    expect(student.isApproved).toBe(true);
    expect(toastServiceMock.showSuccess).toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Approved');
  });
});
