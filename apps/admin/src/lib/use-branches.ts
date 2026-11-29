import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export interface AdminBranch {
  id: string;
  name: string;
  slug: string;
  address: string;
  phones: string[];
  mapUrl: string | null;
  isActive: boolean;
  hours: { weekday: number; opensAt: string; closesAt: string; capacityPerHour: number }[];
  closures: { id: string; date: string; reason: string | null }[];
}

export const useBranches = () =>
  useQuery({
    queryKey: ['branches'],
    queryFn: () => api<AdminBranch[]>('/admin/branches'),
    staleTime: 60_000,
  });
