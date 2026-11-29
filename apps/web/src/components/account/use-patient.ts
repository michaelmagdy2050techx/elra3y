'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api-client';

export interface PatientMe {
  id: string;
  phone: string;
  patientCode: string;
  referralCode: string;
  profiles: {
    id: string;
    fullName: string;
    relation: string;
    birthDate: string | null;
    sex: string | null;
  }[];
}

/** بيانات المريض الداخل. لو مش داخل بيتحوّل لصفحة الدخول ويرجع بعدها. */
export function usePatient() {
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<PatientMe | null>(null);

  const reload = useCallback(async () => {
    try {
      setMe(await api<PatientMe>('/auth/patient/me'));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace(`/login?next=${encodeURIComponent(pathname)}`);
      }
    }
  }, [router, pathname]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { me, reload };
}
