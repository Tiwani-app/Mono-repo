import { useCallback, useEffect, useRef, useState } from 'react';
import {
  subscribeToExpenseSettings,
  subscribeToExpenses,
} from '../services/expenseService';
import { ExpenseRequest, ExpenseSettings } from '../types/expense';
import { DataSyncState } from '../types/sync';
import {
  getFailureSyncState,
  getSnapshotSyncState,
  shouldUpdateLastSyncedAt,
} from '../utils/syncState';

/**
 * Expenses and the organisation's approval chain.
 *
 * They are loaded as a pair because almost nothing can be decided from a
 * request on its own: whether the viewer may approve it, who it is waiting on,
 * and what the current step is called all come from the settings.
 *
 * The settings also decide the shape of the expense query, so the two
 * subscriptions are deliberately separate effects: settings first, then the
 * expense query once the viewer's standing is known.
 */
export const useExpenses = (
  uid: string | null,
  isAdminUser: boolean,
  enabled = true,
) => {
  const [expenses, setExpenses] = useState<ExpenseRequest[]>([]);
  const [settings, setSettings] = useState<ExpenseSettings | null>(null);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [syncState, setSyncState] = useState<DataSyncState>('idle');
  /**
   * Bumped to force a fresh subscription.
   *
   * A Firestore onSnapshot listener is terminal: once it reports an error the
   * listener is dead and never retries by itself. Without this, a transient
   * failure - a missing index that is still building, a dropped connection -
   * left the screen stuck on an error until it was unmounted and remounted,
   * with nothing the reader could do about it.
   */
  const [attempt, setAttempt] = useState(0);
  const hasCachedDataRef = useRef(false);
  const lastSyncedAtRef = useRef(lastSyncedAt);

  hasCachedDataRef.current = expenses.length > 0;
  lastSyncedAtRef.current = lastSyncedAt;

  useEffect(() => {
    if (!enabled) {
      setSettings(null);
      setSettingsLoaded(false);
      return;
    }
    let active = true;
    const unsubscribe = subscribeToExpenseSettings(
      (next) => {
        if (active) {
          setSettings(next);
          setSettingsLoaded(true);
        }
      },
      (settingsError) => {
        if (active) {
          setError(settingsError.message);
          setSettingsLoaded(true);
        }
      },
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setExpenses([]);
      setSyncState('idle');
      setLoading(false);
      return;
    }
    if (!settingsLoaded) {
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    setSyncState('syncing');

    /**
     * An ordinary member may only query their own claims; an admin or an
     * expense officer may query the whole organisation.
     *
     * This is not cosmetic. The read rule permits a document whose `memberId`
     * is the caller, or any document for an admin or officer. Firestore must
     * prove a list query can never return a document the rule would refuse,
     * and a document-dependent clause alone does not prove it - so an
     * unfiltered query by a member is refused outright and the list arrives
     * empty with a permission error.
     */
    const canSeeAll =
      isAdminUser || Boolean(uid && settings?.officerUids.includes(uid));

    const unsubscribe = subscribeToExpenses(
      (records) => {
        if (!active) {
          return;
        }
        setExpenses(records);
        setLoading(false);
      },
      canSeeAll ? null : uid,
      (subscriptionError) => {
        if (!active) {
          return;
        }
        setError(subscriptionError.message);
        setSyncState(
          getFailureSyncState(subscriptionError, hasCachedDataRef.current),
        );
        setLoading(false);
      },
      (meta) => {
        if (!active) {
          return;
        }
        setSyncState(getSnapshotSyncState(meta, lastSyncedAtRef.current));
        if (shouldUpdateLastSyncedAt(meta)) {
          setLastSyncedAt(new Date());
        }
      },
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [attempt, enabled, isAdminUser, settings, settingsLoaded, uid]);

  const retry = useCallback(() => {
    setError(null);
    setAttempt((value) => value + 1);
  }, []);

  const findExpense = useCallback(
    (id: string) => expenses.find((expense) => expense.id === id) ?? null,
    [expenses],
  );

  return {
    expenses,
    settings,
    error,
    loading,
    lastSyncedAt,
    syncState,
    findExpense,
    retry,
  };
};
