import React from 'react';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import AdHocChargeScreen from '../screens/finance/AdHocChargeScreen';
import ChargeLedgerScreen from '../screens/finance/ChargeLedgerScreen';
import ContributionLedgerScreen from '../screens/finance/ContributionLedgerScreen';
import ContributeScreen from '../screens/finance/ContributeScreen';
import ContributionPoolFormScreen from '../screens/finance/ContributionPoolFormScreen';
import ContributionPoolMembersScreen from '../screens/finance/ContributionPoolMembersScreen';
import DuesPeriodFormScreen from '../screens/finance/DuesPeriodFormScreen';
import ExpenseDetailScreen from '../screens/finance/ExpenseDetailScreen';
import ExpenseFormScreen from '../screens/finance/ExpenseFormScreen';
import ExpenseListScreen from '../screens/finance/ExpenseListScreen';
import ExpensePaymentScreen from '../screens/finance/ExpensePaymentScreen';
import ExpenseSettingsScreen from '../screens/finance/ExpenseSettingsScreen';
import DuesPeriodMembersScreen from '../screens/finance/DuesPeriodMembersScreen';
import FinanceAdminScreen from '../screens/finance/FinanceAdminScreen';
import MyContributionsScreen from '../screens/finance/MyContributionsScreen';
import MyLedgerScreen from '../screens/finance/MyLedgerScreen';
import PayChargeScreen from '../screens/finance/PayChargeScreen';
import PaymentStatusScreen from '../screens/finance/PaymentStatusScreen';
import PaystackCheckoutScreen from '../screens/finance/PaystackCheckoutScreen';
import NairaPaymentsScreen from '../screens/finance/NairaPaymentsScreen';
import RecordContributionScreen from '../screens/finance/RecordContributionScreen';
import RecordPaymentScreen from '../screens/finance/RecordPaymentScreen';
import ReportsScreen from '../screens/finance/ReportsScreen';
import RequestWithdrawalScreen from '../screens/finance/RequestWithdrawalScreen';
import WithdrawRequestsScreen from '../screens/finance/WithdrawRequestsScreen';
import { useThemeColors } from '../theme';
import {FinanceStackParamList} from './types';

const Stack = createNativeStackNavigator<FinanceStackParamList>();

const FinanceStack = () => {
  const colors = useThemeColors();
  return (
    <Stack.Navigator
    screenOptions={{
      headerShown: false,
      contentStyle: {backgroundColor: colors.bg.secondary},
    }}>
    <Stack.Screen name="FinanceAdmin" component={FinanceAdminScreen} />
    <Stack.Screen name="MyLedger" component={MyLedgerScreen} />
    <Stack.Screen name="MyContributions" component={MyContributionsScreen} />
    <Stack.Screen name="ChargeLedger" component={ChargeLedgerScreen} />
    <Stack.Screen
      name="ContributionLedger"
      component={ContributionLedgerScreen}
    />
    <Stack.Screen name="DuesPeriodForm" component={DuesPeriodFormScreen} />
    <Stack.Screen name="DuesPeriodMembers" component={DuesPeriodMembersScreen} />
    <Stack.Screen name="ExpenseList" component={ExpenseListScreen} />
    <Stack.Screen name="ExpenseForm" component={ExpenseFormScreen} />
    <Stack.Screen name="ExpenseDetail" component={ExpenseDetailScreen} />
    <Stack.Screen name="ExpensePayment" component={ExpensePaymentScreen} />
    <Stack.Screen name="ExpenseSettings" component={ExpenseSettingsScreen} />
    <Stack.Screen name="RecordPayment" component={RecordPaymentScreen} />
    <Stack.Screen name="PayCharge" component={PayChargeScreen} />
    <Stack.Screen name="Contribute" component={ContributeScreen} />
    <Stack.Screen name="PaystackCheckout" component={PaystackCheckoutScreen} />
    <Stack.Screen name="NairaPayments" component={NairaPaymentsScreen} />
    <Stack.Screen name="PaymentStatus" component={PaymentStatusScreen} />
    <Stack.Screen name="AdHocCharge" component={AdHocChargeScreen} />
    <Stack.Screen
      name="ContributionPoolForm"
      component={ContributionPoolFormScreen}
    />
    <Stack.Screen
      name="RecordContribution"
      component={RecordContributionScreen}
    />
    <Stack.Screen name="WithdrawRequests" component={WithdrawRequestsScreen} />
    <Stack.Screen
      name="RequestWithdrawal"
      component={RequestWithdrawalScreen}
    />
    <Stack.Screen
      name="ContributionPoolMembers"
      component={ContributionPoolMembersScreen}
    />
    <Stack.Screen name="Reports" component={ReportsScreen} />
  </Stack.Navigator>
  );
};

export default FinanceStack;
