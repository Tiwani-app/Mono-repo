import React, { useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ChipRow from '../../components/common/ChipRow';
import EmptyState from '../../components/common/EmptyState';
import GoldButton from '../../components/common/GoldButton';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ScreenHeader from '../../components/common/ScreenHeader';
import ExpenseRow from '../../components/finance/ExpenseRow';
import { useExpenses } from '../../hooks/useExpenses';
import { useAuthStore } from '../../store/authStore';
import { spacing, typography, useThemedStyles, AppColors } from '../../theme';
import {
  bucketExpenses,
  stepTitle,
} from '../../utils/expenseAccess';
import { friendlyDataError } from '../../utils/friendlyError';
import { safeGoBack } from '../../utils/navigation';
import { isAdmin } from '../../utils/roleGuard';

type Tab = 'awaitingMe' | 'mine' | 'all';

const ExpenseListScreen = ({ navigation }: any) => {
  const styles = useThemedStyles(createStyles);
  const { user } = useAuthStore();
  const admin = isAdmin(user);
  const { expenses, settings, error, loading, retry } = useExpenses(user?.uid ?? null, admin);
  const [tab, setTab] = useState<Tab>('awaitingMe');

  const buckets = useMemo(
    () => bucketExpenses(expenses, settings, user?.uid ?? null, admin),
    [admin, expenses, settings, user?.uid],
  );

  const tabs = useMemo(
    () => [
      { label: `Awaiting me (${buckets.awaitingMe.length})`, value: 'awaitingMe' as Tab },
      { label: 'Mine', value: 'mine' as Tab },
      { label: 'All', value: 'all' as Tab },
    ],
    [buckets.awaitingMe.length],
  );

  const visible = buckets[tab];

  const emptyMessage = () => {
    if (tab === 'awaitingMe') {
      return 'Nothing is waiting on you right now.';
    }
    if (tab === 'mine') {
      return 'You have not claimed any expenses yet.';
    }
    return 'No expenses have been filed yet.';
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader
        title="Expenses"
        showBack
        onBack={() => safeGoBack(navigation, "FinanceAdmin")}
      />

      {settings && !settings.enabled ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>
            Expenses are not switched on for your association yet. An admin can
            turn them on in Expense settings.
          </Text>
        </View>
      ) : null}

      <View style={styles.filters}>
        <ChipRow options={tabs} selectedValue={tab} onChange={setTab} />
      </View>

      {loading && expenses.length === 0 ? (
        <LoadingSpinner />
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <EmptyState
              icon="🧾"
              title={error ? 'Could not load expenses' : 'Nothing here'}
              message={friendlyDataError(error) ?? emptyMessage()}
              // A failed Firestore listener never recovers on its own, so an
              // error state needs a way out that is not "quit the screen".
              actionLabel={error ? 'Try again' : undefined}
              onAction={error ? retry : undefined}
            />
          }
          renderItem={({ item }) => (
            <ExpenseRow
              expense={item}
              waitingOn={stepTitle(settings, item.currentStep)}
              showClaimant={tab !== 'mine'}
              onPress={() =>
                navigation.navigate('ExpenseDetail', { requestId: item.id })
              }
            />
          )}
        />
      )}

      <View style={styles.footer}>
        <GoldButton
          label="Claim an expense"
          onPress={() => navigation.navigate('ExpenseForm', {})}
          disabled={Boolean(settings && !settings.enabled)}
          fullWidth
        />
      </View>
    </SafeAreaView>
  );
};

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg.secondary },
    filters: {
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.sm,
    },
    list: {
      padding: spacing.lg,
      paddingTop: spacing.sm,
      gap: spacing.sm,
      flexGrow: 1,
    },
    notice: {
      marginHorizontal: spacing.lg,
      marginBottom: spacing.sm,
      padding: spacing.md,
      borderRadius: 10,
      backgroundColor: `${colors.gold.default}14`,
      borderWidth: 1,
      borderColor: `${colors.gold.default}40`,
    },
    noticeText: {
      fontSize: typography.size.sm,
      color: colors.text.secondary,
      lineHeight: 18,
    },
    footer: {
      padding: spacing.lg,
      borderTopWidth: 1,
      borderTopColor: colors.border.subtle,
      backgroundColor: colors.bg.primary,
    },
  });

export default ExpenseListScreen;
