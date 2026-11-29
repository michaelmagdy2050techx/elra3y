'use client';

import { egyptianMobileSchema } from '@alraei/shared';
import {
  Alert,
  Button,
  Checkbox,
  OtpInput,
  Segmented,
  SelectField,
  TextAreaField,
  TextField,
  cn,
} from '@alraei/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, errorMessage } from '@/lib/api-client';
import { dateTimeLabel, fastingLabel, money } from '@/lib/format';
import type { HomeZone, PublicBranch } from '@/lib/types';
import { ItemPicker } from './item-picker';
import { SlotPicker } from './slot-picker';
import type {
  CatalogPackage,
  CatalogTest,
  DayAvailability,
  Me,
  Quote,
  SelectedItem,
} from './types';

type LocationType = 'BRANCH' | 'HOME';
const RELATIONS = ['SPOUSE', 'CHILD', 'PARENT', 'SIBLING', 'OTHER'] as const;

interface Props {
  tests: CatalogTest[];
  packages: CatalogPackage[];
  branches: PublicBranch[];
  zones: HomeZone[];
  cancellationHours: number;
  initial: { testId?: string; packageId?: string; location?: LocationType };
}

/** الحجز في 4 خطوات في صفحة واحدة، والملخص على الجنب */
export function BookingFlow({
  tests,
  packages,
  branches,
  zones,
  cancellationHours,
  initial,
}: Props) {
  const t = useTranslations('booking');
  const tr = useTranslations('relations');
  const router = useRouter();

  // ---------------------------------------------------------- الاختيارات
  const [selected, setSelected] = useState(() => {
    const m = new Map<string, SelectedItem>();
    const test = tests.find((x) => x.id === initial.testId);
    if (test)
      m.set(`test:${test.id}`, { type: 'test', id: test.id, name: test.nameAr, price: test.price });
    const pkg = packages.find((x) => x.id === initial.packageId);
    if (pkg)
      m.set(`package:${pkg.id}`, { type: 'package', id: pkg.id, name: pkg.name, price: pkg.price });
    return m;
  });
  const toggle = useCallback((item: SelectedItem) => {
    setSelected((prev) => {
      const next = new Map(prev);
      const key = `${item.type}:${item.id}`;
      if (next.has(key)) next.delete(key);
      else next.set(key, item);
      return next;
    });
  }, []);

  const [locationType, setLocationType] = useState<LocationType>(initial.location ?? 'BRANCH');
  const [branchId, setBranchId] = useState(branches.length === 1 ? branches[0]!.id : '');
  const [zoneId, setZoneId] = useState('');
  const [address, setAddress] = useState('');
  const [addressNotes, setAddressNotes] = useState('');

  const [days, setDays] = useState<DayAvailability[] | null>(null);
  const [daysLoading, setDaysLoading] = useState(false);
  const [date, setDate] = useState<string | null>(null);
  const [slotStart, setSlotStart] = useState<string | null>(null);

  const [me, setMe] = useState<Me | null>(null);
  const [profileId, setProfileId] = useState<string>('');
  const [forSelf, setForSelf] = useState<'self' | 'family'>('self');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [relation, setRelation] = useState('');
  const [sex, setSex] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [privacy, setPrivacy] = useState(false);

  const [couponInput, setCouponInput] = useState('');
  const [coupon, setCoupon] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);

  const [otpPhase, setOtpPhase] = useState(false);
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const summaryRef = useRef<HTMLDivElement>(null);

  // ---------------------------------------------------------- المريض لو داخل
  useEffect(() => {
    api<Me>('/auth/patient/me')
      .then((data) => {
        setMe(data);
        setPhone(data.phone);
        const self = data.profiles.find((p) => p.relation === 'SELF');
        if (self) {
          setProfileId(self.id);
          setFullName(self.fullName);
        }
      })
      .catch(() => undefined);
  }, []);

  // ---------------------------------------------------------- المواعيد
  const locationId = locationType === 'BRANCH' ? branchId : zoneId;
  const loadDays = useCallback(async () => {
    if (!locationId) {
      setDays(null);
      return;
    }
    setDaysLoading(true);
    try {
      const data = await api<DayAvailability[]>(
        `/public/booking/availability?locationType=${locationType}&locationId=${locationId}&days=14`,
      );
      setDays(data);
      setDate((d) =>
        d && data.some((x) => x.date === d && x.slots.length)
          ? d
          : (data.find((x) => x.slots.length)?.date ?? null),
      );
    } catch {
      setDays([]);
    } finally {
      setDaysLoading(false);
    }
  }, [locationType, locationId]);
  useEffect(() => {
    setSlotStart(null);
    void loadDays();
  }, [loadDays]);

  // ---------------------------------------------------------- السعر
  const items = useMemo(
    () => [...selected.values()].map(({ type, id }) => ({ type, id })),
    [selected],
  );
  useEffect(() => {
    if (items.length === 0) {
      setQuote(null);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      api<Quote>('/public/booking/quote', {
        method: 'POST',
        signal: ctrl.signal,
        body: {
          items,
          couponCode: coupon || undefined,
          location:
            locationType === 'HOME' && zoneId
              ? { type: 'HOME', zoneId, address: 'x x x x x' }
              : undefined,
        },
      })
        .then(setQuote)
        .catch(() => undefined);
    }, 250);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [items, coupon, locationType, zoneId]);

  // ---------------------------------------------------------- التأكيد
  function validate(): boolean {
    const e: Record<string, string> = {};
    if (items.length === 0) e['items'] = t('missingItems');
    if (!locationId) e['location'] = t('missingLocation');
    if (locationType === 'HOME' && address.trim().length < 5) e['address'] = t('missingAddress');
    if (!slotStart) e['slot'] = t('missingSlot');
    const usingExisting =
      me &&
      profileId &&
      (forSelf === 'self' || profileId !== me.profiles.find((p) => p.relation === 'SELF')?.id);
    if (!usingExisting && fullName.trim().length < 3) e['fullName'] = t('missingName');
    if (!egyptianMobileSchema.safeParse(phone).success) e['phone'] = t('missingPhone');
    if (forSelf === 'family' && !profileId && !relation) e['relation'] = t('missingRelation');
    if (!privacy) e['privacy'] = t('missingPrivacy');
    setErrors(e);
    if (Object.keys(e).length > 0) {
      document
        .querySelector<HTMLElement>(`[data-field="${Object.keys(e)[0]}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }
    return true;
  }

  function bookingBody(otpCode?: string) {
    const familyProfile = forSelf === 'family' && profileId ? profileId : undefined;
    return {
      items,
      location:
        locationType === 'BRANCH'
          ? { type: 'BRANCH', branchId }
          : {
              type: 'HOME',
              zoneId,
              address: address.trim(),
              addressNotes: addressNotes.trim() || undefined,
            },
      slotStart,
      couponCode: coupon || undefined,
      otpCode,
      acceptPrivacyPolicy: true,
      patient: {
        fullName: fullName.trim() || 'مريض',
        phone,
        forSelf: forSelf === 'self',
        profileId: forSelf === 'self' ? (me ? profileId || undefined : undefined) : familyProfile,
        relation: forSelf === 'family' && !familyProfile ? relation : undefined,
        sex: sex || undefined,
        birthDate: birthDate || undefined,
      },
    };
  }

  async function submit() {
    setFormError(null);
    if (!validate()) return;
    setBusy(true);
    try {
      if (!me && !otpPhase) {
        await api('/public/booking/otp', { method: 'POST', body: { phone } });
        setOtpPhase(true);
        return;
      }
      const created = await api<{ id: string; code: string }>('/public/booking', {
        method: 'POST',
        body: bookingBody(me ? undefined : otp),
      });
      router.push(`/book/done?id=${created.id}`);
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === 'SLOT_FULL' || err.code === 'SLOT_UNAVAILABLE')
      ) {
        setSlotStart(null);
        setOtpPhase(false);
        setOtp('');
        void loadDays();
        setErrors({ slot: t('slotTaken') });
        document
          .querySelector('[data-field="slot"]')
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        setFormError(errorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  }

  const zone = zones.find((z) => z.id === zoneId);
  const branch = branches.find((b) => b.id === branchId);
  const placeText =
    locationType === 'HOME'
      ? zone
        ? `${t('atHome')}: ${zone.name}`
        : null
      : (branch?.name ?? null);
  const self = me?.profiles.find((p) => p.relation === 'SELF');
  const family = me?.profiles.filter((p) => p.relation !== 'SELF') ?? [];

  // ---------------------------------------------------------- الملخص
  const summary = (
    <div
      ref={summaryRef}
      id="summary"
      className="scroll-mt-24 rounded-card-lg border border-line bg-white p-5"
    >
      <h2 className="text-lg font-bold text-navy">{t('summary')}</h2>
      {quote ? (
        <div className="mt-4 space-y-4 text-sm">
          <ul className="space-y-2">
            {quote.lines.map((l) => (
              <li key={`${l.type}:${l.id}`} className="flex justify-between gap-3">
                <span className="text-navy">{l.name}</span>
                <span className="shrink-0 text-navy">{money(l.price)}</span>
              </li>
            ))}
          </ul>
          {quote.removedDuplicates.length > 0 ? (
            <Alert tone="neutral">
              {t('duplicateRemoved', { names: quote.removedDuplicates.join('، ') })}
            </Alert>
          ) : null}
          <dl className="space-y-1.5 border-t border-line pt-3">
            {placeText ? <SummaryRow label={t('place')}>{placeText}</SummaryRow> : null}
            {slotStart ? (
              <SummaryRow label={t('time')}>{dateTimeLabel(slotStart)}</SummaryRow>
            ) : null}
            <SummaryRow label={t('fasting')}>
              {fastingLabel(quote.preparation.fastingHours)}
            </SummaryRow>
          </dl>
          <dl className="space-y-1.5 border-t border-line pt-3">
            <SummaryRow label={t('subtotal')}>{money(quote.subtotal)}</SummaryRow>
            {quote.visitFee > 0 ? (
              <SummaryRow label={t('visitFee', { amount: '' }).trim()}>
                {money(quote.visitFee)}
              </SummaryRow>
            ) : null}
            {quote.discount > 0 ? (
              <SummaryRow label={t('discount')}>
                <span className="text-whatsapp">- {money(quote.discount)}</span>
              </SummaryRow>
            ) : null}
            <div className="flex items-baseline justify-between gap-3 pt-1">
              <dt className="font-bold text-navy">{t('total')}</dt>
              <dd className="text-2xl font-bold text-navy">{money(quote.total)}</dd>
            </div>
          </dl>
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted">{t('noItems')}</p>
      )}

      <form
        className="mt-5 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setCoupon(couponInput.trim().toUpperCase());
        }}
      >
        <TextField
          label={t('coupon')}
          value={couponInput}
          onChange={(e) => setCouponInput(e.target.value)}
          dir="ltr"
          className="flex-1"
          error={quote?.coupon && quote.coupon.status !== 'APPLIED' ? quote.coupon.message : null}
          hint={quote?.coupon?.status === 'APPLIED' ? quote.coupon.message : undefined}
        />
        {coupon ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setCoupon('');
              setCouponInput('');
            }}
            className={cn(quote?.coupon?.status !== 'APPLIED' && 'mb-7')}
          >
            {t('removeCoupon')}
          </Button>
        ) : (
          <Button type="submit" variant="outline" disabled={!couponInput.trim()}>
            {t('applyCoupon')}
          </Button>
        )}
      </form>

      <fieldset className="mt-5">
        <legend className="text-sm font-medium text-navy">{t('payment')}</legend>
        <label className="mt-2 flex min-h-touch items-center gap-3 rounded-xl border border-brand bg-brand/5 px-4 text-sm text-navy">
          <input type="radio" name="payment" checked readOnly className="size-4 accent-brand" />
          {t('payOnVisit')}
        </label>
      </fieldset>

      <div className="mt-5 space-y-3">
        {otpPhase ? (
          <div className="space-y-3">
            <Alert tone="info">{t('otpSent', { phone })}</Alert>
            <OtpInput value={otp} onChange={setOtp} autoFocus />
            <button
              type="button"
              className="min-h-touch text-sm font-medium text-brand"
              onClick={() => {
                setOtpPhase(false);
                setOtp('');
              }}
            >
              {t('changePhone')}
            </button>
          </div>
        ) : null}
        {formError ? <Alert tone="error">{formError}</Alert> : null}
        <Button
          type="button"
          variant="booking"
          size="lg"
          className="w-full"
          disabled={busy || (otpPhase && otp.length !== 6)}
          onClick={submit}
        >
          {!me && !otpPhase ? t('sendCode') : t('confirm')}
        </Button>
        <p className="text-xs leading-relaxed text-muted">
          {t('windowNote', { hours: cancellationHours })}
        </p>
      </div>
    </div>
  );

  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8 pb-28 lg:grid-cols-[1fr_380px] lg:pb-12">
      <div className="min-w-0 space-y-10">
        <h1 className="text-3xl font-bold text-navy">{t('title')}</h1>

        <Step
          n={1}
          title={t('step1')}
          aside={
            <span className="text-sm text-brand">
              {t('selectedCount', { count: selected.size })}
            </span>
          }
          field="items"
          error={errors['items']}
        >
          <ItemPicker tests={tests} packages={packages} selected={selected} onToggle={toggle} />
        </Step>

        <Step n={2} title={t('step2')} field="location" error={errors['location']}>
          <div className="space-y-4">
            <Segmented
              label={t('step2')}
              value={locationType}
              onChange={setLocationType}
              options={[
                { value: 'BRANCH', label: t('atBranch') },
                { value: 'HOME', label: t('atHome') },
              ]}
            />
            {locationType === 'BRANCH' ? (
              branches.length > 1 ? (
                <SelectField
                  label={t('branch')}
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                >
                  <option value="">—</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </SelectField>
              ) : branch ? (
                <p className="rounded-xl bg-surface px-4 py-3 text-sm text-navy">
                  <span className="font-medium">{branch.name}</span>
                  <span className="block text-muted">{branch.address}</span>
                </p>
              ) : null
            ) : (
              <div className="space-y-4">
                <SelectField
                  label={t('zone')}
                  value={zoneId}
                  onChange={(e) => setZoneId(e.target.value)}
                >
                  <option value="">{t('chooseZone')}</option>
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name} ({t('visitFee', { amount: money(z.visitFee) })})
                    </option>
                  ))}
                </SelectField>
                <div data-field="address">
                  <TextAreaField
                    label={t('address')}
                    hint={t('addressHint')}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    error={errors['address']}
                    rows={2}
                    autoComplete="street-address"
                  />
                </div>
                <TextField
                  label={t('addressNotes')}
                  value={addressNotes}
                  onChange={(e) => setAddressNotes(e.target.value)}
                />
              </div>
            )}
          </div>
        </Step>

        <Step n={3} title={t('step3')} field="slot" error={errors['slot']}>
          <SlotPicker
            days={days}
            loading={daysLoading}
            date={date}
            slotStart={slotStart}
            onDate={(d) => {
              setDate(d);
              setSlotStart(null);
            }}
            onSlot={setSlotStart}
          />
        </Step>

        <Step n={4} title={t('step4')}>
          <div className="space-y-4">
            {me ? (
              <p className="text-sm text-muted">{t('signedInAs', { phone: me.phone })}</p>
            ) : null}
            <Segmented
              label={t('forWhom')}
              value={forSelf}
              onChange={(v) => {
                setForSelf(v);
                setProfileId(v === 'self' ? (self?.id ?? '') : '');
                setFullName(v === 'self' ? (self?.fullName ?? '') : '');
              }}
              options={[
                { value: 'self', label: t('forMe') },
                { value: 'family', label: t('forFamily') },
              ]}
            />
            {forSelf === 'family' && family.length > 0 ? (
              <div role="radiogroup" aria-label={t('forWhom')} className="flex flex-wrap gap-2">
                {[...family, { id: '', fullName: t('newPerson'), relation: '' }].map((p) => (
                  <button
                    key={p.id || 'new'}
                    type="button"
                    role="radio"
                    aria-checked={profileId === p.id}
                    onClick={() => {
                      setProfileId(p.id);
                      setFullName(p.id ? p.fullName : '');
                    }}
                    className={cn(
                      'min-h-touch rounded-xl border px-4 text-sm',
                      profileId === p.id
                        ? 'border-brand bg-brand/5 text-brand'
                        : 'border-line text-navy',
                    )}
                  >
                    {p.fullName}
                  </button>
                ))}
              </div>
            ) : null}
            {!(me && profileId) ? (
              <div data-field="fullName">
                <TextField
                  label={forSelf === 'self' ? t('fullName') : t('patientName')}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  error={errors['fullName']}
                  autoComplete={forSelf === 'self' ? 'name' : 'off'}
                />
              </div>
            ) : null}
            {!me ? (
              <div data-field="phone">
                <TextField
                  label={t('phone')}
                  hint={t('phoneHint')}
                  type="tel"
                  inputMode="tel"
                  dir="ltr"
                  autoComplete="tel"
                  placeholder="01xxxxxxxxx"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    setOtpPhase(false);
                  }}
                  error={errors['phone']}
                  className="[&_input]:text-start"
                />
              </div>
            ) : null}
            {forSelf === 'family' && !profileId ? (
              <div className="grid gap-4 sm:grid-cols-3" data-field="relation">
                <SelectField
                  label={t('relation')}
                  value={relation}
                  onChange={(e) => setRelation(e.target.value)}
                  error={errors['relation']}
                >
                  <option value="">—</option>
                  {RELATIONS.map((r) => (
                    <option key={r} value={r}>
                      {tr(r)}
                    </option>
                  ))}
                </SelectField>
                <SelectField label={t('sex')} value={sex} onChange={(e) => setSex(e.target.value)}>
                  <option value="">—</option>
                  <option value="MALE">{t('male')}</option>
                  <option value="FEMALE">{t('female')}</option>
                </SelectField>
                <TextField
                  label={t('birthDate')}
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  max={new Date().toISOString().slice(0, 10)}
                />
              </div>
            ) : null}
            <div data-field="privacy">
              <Checkbox
                checked={privacy}
                onChange={(e) => setPrivacy(e.target.checked)}
                label={t.rich('privacy', {
                  link: (chunks) => (
                    <Link
                      href="/privacy"
                      target="_blank"
                      className="text-brand underline underline-offset-2"
                    >
                      {chunks}
                    </Link>
                  ),
                })}
              />
              {errors['privacy'] ? (
                <p role="alert" className="text-sm text-blood">
                  {errors['privacy']}
                </p>
              ) : null}
            </div>
          </div>
        </Step>
      </div>

      {/* الملخص بيترسم مرة واحدة: تحت الخطوات في الموبايل، وثابت على الجنب في الكمبيوتر */}
      <aside aria-label={t('summary')} className="min-w-0">
        <div className="lg:sticky lg:top-24">{summary}</div>
      </aside>

      {/* شريط ثابت تحت في الموبايل: الإجمالي وزرار يوديك للملخص */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white px-4 py-3 lg:hidden">
        <div className="mx-auto flex max-w-6xl items-center gap-3 pe-16">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted">{t('selectedCount', { count: selected.size })}</p>
            <p className="text-lg font-bold text-navy">{quote ? money(quote.total) : '—'}</p>
          </div>
          <Button
            type="button"
            variant="booking"
            onClick={() =>
              summaryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
          >
            {t('review')}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Step({
  n,
  title,
  aside,
  field,
  error,
  children,
}: {
  n: number;
  title: string;
  aside?: ReactNode;
  field?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`step-${n}`} data-field={field} className="scroll-mt-24 space-y-4">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-navy font-bold text-white"
        >
          {n}
        </span>
        <h2 id={`step-${n}`} className="flex-1 text-xl font-bold text-navy">
          {title}
        </h2>
        {aside}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-blood">
          {error}
        </p>
      ) : null}
      {children}
    </section>
  );
}

function SummaryRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-end text-navy">{children}</dd>
    </div>
  );
}
