import {
  doc,
  getDoc,
  setDoc,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { db, syncUserProfileToFirebase } from './firebase';
import { User } from '../types/chat';
import { getServerNowMs } from '../utils/presenceStatus';

export const FREE_TRIAL_FEATURES = [
  'create_voice_room',
  'create_text_room',
  'send_gift',
  'private_media',
  'voice_call',
  'video_call',
  'ludo_wager',
  'profile_custom',
] as const;

export type FreeTrialFeatureKey = (typeof FREE_TRIAL_FEATURES)[number] | string;

export interface TrialUsageRecord {
  used: boolean;
  usedAt: number;
}

export interface FreeTrialStatusSnapshot {
  trials: Record<string, TrialUsageRecord>;
  welcomeBonusClaimed: boolean;
  referralClaimed: boolean;
}

const LOCAL_TRIALS_PREFIX = 'shat_masr_free_trials_v2_';
const LOCAL_TRIALS_DEV_PREFIX = 'shat_masr_free_trials_dev_v2_';
const LOCAL_WELCOME_PREFIX = 'shat_masr_welcome_bonus_v1_';
const LOCAL_WELCOME_DEV_PREFIX = 'shat_masr_welcome_bonus_dev_v1_';
const LOCAL_REF_PENDING_KEY = 'shat_masr_pending_ref_uid';
const LOCAL_REF_CLAIMED_PREFIX = 'shat_masr_ref_claimed_v1_';
const LOCAL_STREAK_PREFIX = 'shat_masr_daily_streak_v1_';

async function postJsonSafe<T = any>(url: string, body: Record<string, unknown>): Promise<T | null> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) return null;
    const data = await res.json().catch(() => null);
    if (!res.ok) return null;
    return data as T;
  } catch {
    return null;
  }
}

async function getJsonSafe<T = any>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url);
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) return null;
    const data = await res.json().catch(() => null);
    if (!res.ok) return null;
    return data as T;
  } catch {
    return null;
  }
}

export function captureReferralFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const rawRef = (params.get('ref') || '').trim();
    if (rawRef && rawRef.length >= 4 && rawRef.length <= 128) {
      localStorage.setItem(LOCAL_REF_PENDING_KEY, rawRef);
      params.delete('ref');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState(window.history.state, '', nextUrl);
      return rawRef;
    }
    return localStorage.getItem(LOCAL_REF_PENDING_KEY);
  } catch {
    return null;
  }
}

function readLocalTrialsMap(userId: string, deviceId: string): Record<string, TrialUsageRecord> {
  const merged: Record<string, TrialUsageRecord> = {};
  if (typeof window === 'undefined') return merged;
  try {
    if (userId) {
      const rawU = localStorage.getItem(`${LOCAL_TRIALS_PREFIX}${userId}`);
      if (rawU) Object.assign(merged, JSON.parse(rawU));
    }
    if (deviceId) {
      const rawD = localStorage.getItem(`${LOCAL_TRIALS_DEV_PREFIX}${deviceId}`);
      if (rawD) Object.assign(merged, JSON.parse(rawD));
    }
  } catch {}
  return merged;
}

function writeLocalTrialsMap(userId: string, deviceId: string, trials: Record<string, TrialUsageRecord>): void {
  if (typeof window === 'undefined') return;
  try {
    if (userId) {
      const prev = readLocalTrialsMap(userId, '');
      localStorage.setItem(`${LOCAL_TRIALS_PREFIX}${userId}`, JSON.stringify({ ...prev, ...trials }));
    }
    if (deviceId) {
      const prev = readLocalTrialsMap('', deviceId);
      localStorage.setItem(`${LOCAL_TRIALS_DEV_PREFIX}${deviceId}`, JSON.stringify({ ...prev, ...trials }));
    }
  } catch {}
}

export async function fetchFreeTrialStatus(userId: string, deviceId: string): Promise<FreeTrialStatusSnapshot> {
  const trials = readLocalTrialsMap(userId, deviceId);
  let welcomeBonusClaimed = false;
  let referralClaimed = false;

  if (typeof window !== 'undefined') {
    welcomeBonusClaimed =
      localStorage.getItem(`${LOCAL_WELCOME_PREFIX}${userId}`) === '1' ||
      localStorage.getItem(`${LOCAL_WELCOME_DEV_PREFIX}${deviceId}`) === '1';
    referralClaimed = localStorage.getItem(`${LOCAL_REF_CLAIMED_PREFIX}${userId}`) === '1';
  }

  const serverRes = await getJsonSafe<{
    ok?: boolean;
    trials?: Record<string, TrialUsageRecord>;
    welcomeBonusClaimed?: boolean;
    referralClaimed?: boolean;
  }>(`/api/trials/status?userId=${encodeURIComponent(userId)}&deviceId=${encodeURIComponent(deviceId)}`);

  if (serverRes?.ok) {
    if (serverRes.trials) Object.assign(trials, serverRes.trials);
    if (serverRes.welcomeBonusClaimed) welcomeBonusClaimed = true;
    if (serverRes.referralClaimed) referralClaimed = true;
    writeLocalTrialsMap(userId, deviceId, trials);
  }

  if (db && (userId || deviceId)) {
    try {
      const keys = [userId ? `uid_${userId}` : '', deviceId ? `dev_${deviceId}` : ''].filter(Boolean);
      const snaps = await Promise.all(keys.map((k) => getDoc(doc(db!, 'freeTrials', k)).catch(() => null)));
      snaps.forEach((snap) => {
        if (!snap || !snap.exists()) return;
        const data = snap.data() || {};
        if (data.trials && typeof data.trials === 'object') {
          Object.entries(data.trials).forEach(([k, v]: [string, any]) => {
            if (v && v.used) trials[k] = { used: true, usedAt: Number(v.usedAt) || Date.now() };
          });
        }
        if (data.welcomeBonusClaimed) welcomeBonusClaimed = true;
        if (data.referralClaimed) referralClaimed = true;
      });
      writeLocalTrialsMap(userId, deviceId, trials);
    } catch {}
  }

  return { trials, welcomeBonusClaimed, referralClaimed };
}

function normalizeFeatureBucket(featureKey: string): string {
  if (featureKey.startsWith('send_gift_')) return 'send_gift';
  return featureKey;
}

export async function checkFreeTrialUsed(
  userId: string,
  deviceId: string,
  featureKey: FreeTrialFeatureKey
): Promise<boolean> {
  const bucket = normalizeFeatureBucket(featureKey);
  const local = readLocalTrialsMap(userId, deviceId);
  if (local[bucket]?.used || local[featureKey]?.used) return true;

  const status = await fetchFreeTrialStatus(userId, deviceId);
  return Boolean(status.trials[bucket]?.used || status.trials[featureKey]?.used);
}

export async function consumeFreeTrial(
  userId: string,
  deviceId: string,
  featureKey: FreeTrialFeatureKey
): Promise<boolean> {
  if (!userId && !deviceId) return false;
  const bucket = normalizeFeatureBucket(featureKey);
  const now = getServerNowMs();
  const patch: Record<string, TrialUsageRecord> = {
    [bucket]: { used: true, usedAt: now },
  };
  writeLocalTrialsMap(userId, deviceId, patch);

  await postJsonSafe('/api/trials/consume', { userId, deviceId, feature: bucket, consumedAt: now });

  if (db) {
    try {
      const writes: Promise<any>[] = [];
      if (userId) {
        writes.push(
          setDoc(
            doc(db, 'freeTrials', `uid_${userId}`),
            {
              userId,
              deviceId,
              trials: { [bucket]: { used: true, usedAt: now } },
              updatedAt: now,
            },
            { merge: true }
          )
        );
        writes.push(
          setDoc(
            doc(db, 'starter_trials', `uid_${userId}`),
            { userId, deviceId, feature: bucket, consumedAt: now },
            { merge: true }
          )
        );
      }
      if (deviceId) {
        writes.push(
          setDoc(
            doc(db, 'freeTrials', `dev_${deviceId}`),
            {
              userId,
              deviceId,
              trials: { [bucket]: { used: true, usedAt: now } },
              updatedAt: now,
            },
            { merge: true }
          )
        );
      }
      await Promise.allSettled(writes);
    } catch {}
  }

  return true;
}

export async function claimWelcomeBonusOnce(
  user: User,
  deviceId: string
): Promise<{ granted: boolean; amount: number; newCoins: number }> {
  const WELCOME_COINS = 150;
  if (!user?.id || user.isGuest || user.role === 'guest' || user.authProvider === 'guest') {
    return { granted: false, amount: 0, newCoins: user?.coins || 0 };
  }
  if (typeof window !== 'undefined') {
    if (
      localStorage.getItem(`${LOCAL_WELCOME_PREFIX}${user.id}`) === '1' ||
      (deviceId && localStorage.getItem(`${LOCAL_WELCOME_DEV_PREFIX}${deviceId}`) === '1')
    ) {
      return { granted: false, amount: 0, newCoins: user.coins || 0 };
    }
  }

  const serverCheck = await postJsonSafe<{ ok?: boolean; granted?: boolean; amount?: number }>(
    '/api/bonus/welcome',
    { userId: user.id, deviceId, amount: WELCOME_COINS }
  );
  if (serverCheck?.ok && serverCheck.granted === false) {
    if (typeof window !== 'undefined') {
      localStorage.setItem(`${LOCAL_WELCOME_PREFIX}${user.id}`, '1');
      if (deviceId) localStorage.setItem(`${LOCAL_WELCOME_DEV_PREFIX}${deviceId}`, '1');
    }
    return { granted: false, amount: 0, newCoins: user.coins || 0 };
  }

  let alreadyOnFirestore = false;
  if (db) {
    try {
      const [uTrialSnap, dTrialSnap] = await Promise.all([
        getDoc(doc(db, 'freeTrials', `uid_${user.id}`)).catch(() => null),
        deviceId ? getDoc(doc(db, 'freeTrials', `dev_${deviceId}`)).catch(() => null) : Promise.resolve(null),
      ]);
      if (uTrialSnap?.data()?.welcomeBonusClaimed || dTrialSnap?.data()?.welcomeBonusClaimed) {
        alreadyOnFirestore = true;
      }
    } catch {}
  }

  if (alreadyOnFirestore) {
    if (typeof window !== 'undefined') {
      localStorage.setItem(`${LOCAL_WELCOME_PREFIX}${user.id}`, '1');
      if (deviceId) localStorage.setItem(`${LOCAL_WELCOME_DEV_PREFIX}${deviceId}`, '1');
    }
    return { granted: false, amount: 0, newCoins: user.coins || 0 };
  }

  const now = getServerNowMs();
  let nextCoins = (user.coins || 0) + WELCOME_COINS;

  if (db) {
    try {
      await runTransaction(db, async (tx) => {
        const userRef = doc(db!, 'users', user.id);
        const userSnap = await tx.get(userRef);
        const data = userSnap.data() || {};
        if (data.welcomeBonusClaimed) {
          nextCoins = Number(data.coins) || user.coins || 0;
          alreadyOnFirestore = true;
          return;
        }
        nextCoins = (Number(data.coins) || user.coins || 0) + WELCOME_COINS;
        tx.set(
          userRef,
          { coins: nextCoins, welcomeBonusClaimed: true, updatedAt: now },
          { merge: true }
        );
      });
    } catch {}
  }

  if (alreadyOnFirestore) {
    if (typeof window !== 'undefined') {
      localStorage.setItem(`${LOCAL_WELCOME_PREFIX}${user.id}`, '1');
      if (deviceId) localStorage.setItem(`${LOCAL_WELCOME_DEV_PREFIX}${deviceId}`, '1');
    }
    return { granted: false, amount: 0, newCoins: nextCoins };
  }

  if (typeof window !== 'undefined') {
    localStorage.setItem(`${LOCAL_WELCOME_PREFIX}${user.id}`, '1');
    if (deviceId) localStorage.setItem(`${LOCAL_WELCOME_DEV_PREFIX}${deviceId}`, '1');
  }

  if (db) {
    const txId = `welcome_${user.id}`;
    await Promise.allSettled([
      setDoc(
        doc(db, 'freeTrials', `uid_${user.id}`),
        { userId: user.id, deviceId, welcomeBonusClaimed: true, welcomeBonusAt: now, updatedAt: now },
        { merge: true }
      ),
      ...(deviceId
        ? [
            setDoc(
              doc(db, 'freeTrials', `dev_${deviceId}`),
              { userId: user.id, deviceId, welcomeBonusClaimed: true, welcomeBonusAt: now, updatedAt: now },
              { merge: true }
            ),
          ]
        : []),
      setDoc(
        doc(db, 'transactions', txId),
        {
          id: txId,
          userId: user.id,
          type: 'welcome_bonus',
          itemName: 'مكافأة ترحيبية للتسجيل لأول مرة',
          coinsAmount: WELCOME_COINS,
          status: 'approved',
          createdAt: now,
        },
        { merge: true }
      ),
    ]);
  }

  return { granted: true, amount: WELCOME_COINS, newCoins: nextCoins };
}

export async function claimPendingReferralIfEligible(
  user: User,
  deviceId: string
): Promise<{ claimed: boolean; rewardCoins: number; referrerId?: string }> {
  if (!user?.id || user.isGuest || user.role === 'guest' || user.authProvider === 'guest') {
    return { claimed: false, rewardCoins: 0 };
  }
  const referrerId = captureReferralFromUrl();
  if (!referrerId || referrerId === user.id) {
    return { claimed: false, rewardCoins: 0 };
  }
  if (typeof window !== 'undefined') {
    if (localStorage.getItem(`${LOCAL_REF_CLAIMED_PREFIX}${user.id}`) === '1') {
      return { claimed: false, rewardCoins: 0 };
    }
  }

  const REFERRER_REWARD = 200;
  const REFERRED_REWARD = 100;
  const now = getServerNowMs();

  const serverCheck = await postJsonSafe<{ ok?: boolean; claimed?: boolean }>(
    '/api/bonus/referral',
    {
      referrerId,
      referredUserId: user.id,
      deviceId,
      referrerReward: REFERRER_REWARD,
      referredReward: REFERRED_REWARD,
    }
  );
  if (serverCheck?.ok && serverCheck.claimed === false) {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(LOCAL_REF_PENDING_KEY);
      localStorage.setItem(`${LOCAL_REF_CLAIMED_PREFIX}${user.id}`, '1');
    }
    return { claimed: false, rewardCoins: 0 };
  }

  let succeeded = false;
  if (db) {
    try {
      const refDocId = `ref_${user.id}`;
      const existingSnap = await getDoc(doc(db, 'referrals', refDocId)).catch(() => null);
      if (existingSnap?.exists()) {
        if (typeof window !== 'undefined') {
          localStorage.removeItem(LOCAL_REF_PENDING_KEY);
          localStorage.setItem(`${LOCAL_REF_CLAIMED_PREFIX}${user.id}`, '1');
        }
        return { claimed: false, rewardCoins: 0 };
      }

      const referrerRef = doc(db, 'users', referrerId);
      const referredRef = doc(db, 'users', user.id);

      await runTransaction(db, async (tx) => {
        const [rSnap, uSnap] = await Promise.all([tx.get(referrerRef), tx.get(referredRef)]);
        if (!rSnap.exists()) return;
        if (uSnap.data()?.referredBy) return;

        const rCoins = (Number(rSnap.data()?.coins) || 0) + REFERRER_REWARD;
        const uCoins = (Number(uSnap.data()?.coins) || user.coins || 0) + REFERRED_REWARD;

        tx.set(referrerRef, { coins: rCoins, updatedAt: now }, { merge: true });
        tx.set(referredRef, { coins: uCoins, referredBy: referrerId, updatedAt: now }, { merge: true });
        tx.set(doc(db!, 'referrals', refDocId), {
          id: refDocId,
          referrerId,
          referredUserId: user.id,
          deviceId,
          referrerReward: REFERRER_REWARD,
          referredReward: REFERRED_REWARD,
          createdAt: now,
          createdAtServer: serverTimestamp(),
        });
        succeeded = true;
      });
    } catch {}
  } else {
    succeeded = true;
  }

  if (typeof window !== 'undefined') {
    localStorage.removeItem(LOCAL_REF_PENDING_KEY);
    localStorage.setItem(`${LOCAL_REF_CLAIMED_PREFIX}${user.id}`, '1');
  }

  if (succeeded && db) {
    setDoc(
      doc(db, 'freeTrials', `uid_${user.id}`),
      { userId: user.id, deviceId, referralClaimed: true, updatedAt: now },
      { merge: true }
    ).catch(() => {});
  }

  return { claimed: succeeded, rewardCoins: succeeded ? REFERRED_REWARD : 0, referrerId };
}

export async function claimDailyLoginStreakReward(
  user: User
): Promise<{ rewarded: boolean; streakDays: number; rewardCoins: number; updatedUser?: User }> {
  if (!user?.id || user.isGuest || user.role === 'guest' || user.authProvider === 'guest') {
    return { rewarded: false, streakDays: user?.streakDays || 0, rewardCoins: 0 };
  }
  const today = new Date().toISOString().slice(0, 10);
  const storageKey = `${LOCAL_STREAK_PREFIX}${user.id}`;
  let savedDay = user.lastLoginDateKey || '';
  let savedStreak = Number(user.streakDays) || 0;

  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        const parsedDay = parsed.lastLoginDateKey || parsed.lastLoginDate;
        if (parsedDay && (!savedDay || parsedDay > savedDay)) {
          savedDay = parsedDay;
        }
        if (typeof parsed.streakDays === 'number' && parsed.streakDays > savedStreak) {
          savedStreak = parsed.streakDays;
        }
      }
    } catch {}
  }

  if (savedDay === today) {
    return { rewarded: false, streakDays: Math.max(1, savedStreak), rewardCoins: 0 };
  }

  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const nextStreak = savedDay === yesterday ? savedStreak + 1 : 1;
  const rewardCoins = 25 + Math.min(nextStreak, 7) * 5;

  const updatedUser: User = {
    ...user,
    lastLoginDateKey: today,
    streakDays: nextStreak,
    coins: (Number(user.coins) || 0) + rewardCoins,
  };

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ lastLoginDate: today, streakDays: nextStreak }));
    } catch {}
  }

  await syncUserProfileToFirebase(updatedUser).catch(() => {});

  return { rewarded: true, streakDays: nextStreak, rewardCoins, updatedUser };
}
