import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, type ReactNode } from 'react';
import { api, ApiError } from './api';

export type Role = 'RECEPTIONIST' | 'HOME_TECHNICIAN' | 'CHEMIST' | 'BRANCH_MANAGER' | 'ADMIN';

export interface StaffMe {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  branches: { branch: { id: string; name: string } }[];
}

const AuthContext = createContext<{ me: StaffMe | null; loading: boolean; refetch: () => void }>({
  me: null,
  loading: true,
  refetch: () => undefined,
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const q = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return await api<StaffMe>('/auth/staff/me');
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    staleTime: 60_000,
  });
  return (
    <AuthContext.Provider
      value={{ me: q.data ?? null, loading: q.isLoading, refetch: () => void q.refetch() }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

export function useLogout() {
  const qc = useQueryClient();
  return async () => {
    await api('/auth/staff/logout', 'POST').catch(() => undefined);
    qc.clear();
    window.location.assign('/login');
  };
}

/** الصلاحيات في الواجهة للعرض بس. الـ API هو اللي بيمنع فعلاً. */
export const can = {
  results: (r?: Role) => r === 'CHEMIST' || r === 'BRANCH_MANAGER' || r === 'ADMIN',
  approve: (r?: Role) => r === 'CHEMIST' || r === 'ADMIN',
  bookings: (r?: Role) => r !== undefined && r !== 'HOME_TECHNICIAN',
  manageBookings: (r?: Role) => r === 'RECEPTIONIST' || r === 'BRANCH_MANAGER' || r === 'ADMIN',
  admin: (r?: Role) => r === 'ADMIN',
  branches: (r?: Role) => r === 'ADMIN' || r === 'BRANCH_MANAGER',
  revenue: (r?: Role) => r === 'ADMIN' || r === 'BRANCH_MANAGER',
  ranges: (r?: Role) => r === 'ADMIN' || r === 'CHEMIST',
};
