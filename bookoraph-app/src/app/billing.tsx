import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/app-text';
import {
  Button,
  Card,
  NativeListGroup,
  NativeListRow,
  Screen,
  SegmentedControl,
  StatusBadge,
} from '@/components/ui';
import {
  buildManualPaymentMessage,
  buildManualPaymentReference,
  computeNextDueDate,
  EMPTY_PLATFORM_BILLING_SETTINGS,
  fetchPlatformBillingSettings,
  MANUAL_BILLING_CHANNELS,
  type PlatformBillingSettings,
  type PublicSubscriptionPlan,
  type SubscriptionCheckoutSession,
} from '@/lib/billing';
import { openExternalLink } from '@/lib/external-links';
import { goBackOrReplace } from '@/lib/navigation';
import { useApp } from '@/providers/app-provider';
import { colors, radius, space } from '@/theme';

const formatCurrency = (amount: number) =>
  `₱${Number(amount ?? 0).toLocaleString('en-PH', { maximumFractionDigits: 0 })}`;

const formatDate = (value: Date | string | null | undefined) => {
  if (!value) return '—';
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
};

const CHANNEL_ICONS: Record<(typeof MANUAL_BILLING_CHANNELS)[number]['id'], 'wallet-outline' | 'phone-portrait-outline' | 'business-outline'> = {
  gcash: 'wallet-outline',
  maya: 'phone-portrait-outline',
  bank: 'business-outline',
};

export default function BillingScreen() {
  const {
    session,
    businessName,
    subscription,
    subscriptionPlans,
    checkoutSessions,
    subscriptionAlert,
    refreshSubscription,
  } = useApp();

  const [refreshing, setRefreshing] = useState(false);
  const [cycle, setCycle] = useState<'monthly' | 'annual'>('monthly');
  const [selectedPlan, setSelectedPlan] = useState<PublicSubscriptionPlan | null>(null);
  const [selectedChannel, setSelectedChannel] =
    useState<(typeof MANUAL_BILLING_CHANNELS)[number]['id']>('gcash');
  const [copiedRef, setCopiedRef] = useState(false);
  const [platformBilling, setPlatformBilling] = useState<PlatformBillingSettings>({
    ...EMPTY_PLATFORM_BILLING_SETTINGS,
  });

  useEffect(() => {
    let active = true;
    void fetchPlatformBillingSettings().then((res) => {
      if (active) setPlatformBilling(res);
    });
    return () => {
      active = false;
    };
  }, []);

  const plansToShow = useMemo<PublicSubscriptionPlan[]>(() => {
    if (subscriptionPlans.length > 0) return subscriptionPlans;
    return [
      {
        code: 'free',
        name: 'Free',
        description: 'Perfect for getting started.',
        monthly_price_php: 0,
        annual_price_php: 0,
        currency: 'PHP',
        max_staff: 1,
        max_locations: 1,
        features: ['1 business location', 'Basic booking calendar', 'Up to 1 staff', 'Service management'],
        sort_order: 1,
      },
      {
        code: 'starter',
        name: 'Starter',
        description: 'Ideal for small salons.',
        monthly_price_php: 249,
        annual_price_php: 2490,
        currency: 'PHP',
        max_staff: 3,
        max_locations: 1,
        features: ['1 business location', 'Up to 3 staff', 'Online booking page', 'Automated reminders', 'Customer management'],
        sort_order: 2,
      },
      {
        code: 'pro',
        name: 'Pro',
        description: 'For growing salons.',
        monthly_price_php: 499,
        annual_price_php: 4990,
        currency: 'PHP',
        max_staff: null,
        max_locations: 3,
        features: ['Up to 3 locations', 'Unlimited staff', 'Service packages', 'Payments (GCash, Maya, cards)', 'Reports & analytics'],
        sort_order: 3,
      },
    ];
  }, [subscriptionPlans]);

  const currentCode = subscription?.plan_code || 'starter';
  const currentPlanObj = plansToShow.find((p) => p.code === currentCode) || plansToShow[1] || plansToShow[0];
  const nextDue = computeNextDueDate(subscription);

  const onRefresh = async () => {
    setRefreshing(true);
    const [, nextBilling] = await Promise.all([
      refreshSubscription(),
      fetchPlatformBillingSettings(),
    ]);
    setPlatformBilling(nextBilling);
    setRefreshing(false);
  };

  const openPaymentSheet = (plan: PublicSubscriptionPlan) => {
    setSelectedPlan(plan);
    setCopiedRef(false);
  };

  const selectedPrice = selectedPlan
    ? cycle === 'annual'
      ? selectedPlan.annual_price_php
      : selectedPlan.monthly_price_php
    : 0;

  const activeChannelObj =
    MANUAL_BILLING_CHANNELS.find((c) => c.id === selectedChannel) || MANUAL_BILLING_CHANNELS[0];

  const activeAccountDetails = useMemo(() => {
    if (selectedChannel === 'gcash') {
      return {
        bankLabel: '',
        name: platformBilling.gcash_name,
        number: platformBilling.gcash_number,
        qrUrl: platformBilling.gcash_qr_url,
      };
    }
    if (selectedChannel === 'maya') {
      return {
        bankLabel: '',
        name: platformBilling.maya_name,
        number: platformBilling.maya_number,
        qrUrl: platformBilling.maya_qr_url,
      };
    }
    return {
      bankLabel: platformBilling.bank_name,
      name: platformBilling.bank_account_name,
      number: platformBilling.bank_account_number,
      qrUrl: platformBilling.bank_qr_url,
    };
  }, [platformBilling, selectedChannel]);

  const copyAccountNumber = async () => {
    if (!activeAccountDetails.number) return;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(activeAccountDetails.number);
        Alert.alert('Copied', `${activeChannelObj.label} account number copied.`);
        return;
      }
      await Share.share({ message: activeAccountDetails.number });
    } catch {
      Alert.alert(activeChannelObj.label, activeAccountDetails.number);
    }
  };

  const paymentReference = selectedPlan
    ? buildManualPaymentReference({
        businessName,
        email: session?.user?.email,
        planCode: selectedPlan.code,
        billingCycle: cycle,
      })
    : '';

  const copyOrShareDetails = async (mode: 'copy' | 'share') => {
    if (!selectedPlan) return;
    const message = buildManualPaymentMessage({
      businessName,
      email: session?.user?.email,
      planName: selectedPlan.name,
      planCode: selectedPlan.code,
      billingCycle: cycle,
      amountPhp: selectedPrice,
      methodLabel: activeChannelObj.label,
    });
    try {
      if (mode === 'copy' && Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(message);
        setCopiedRef(true);
        Alert.alert('Copied', 'Payment details copied! Send this along with your transfer receipt.');
        return;
      }
      await Share.share({ message, title: 'Bookora PH Subscription Payment' });
      setCopiedRef(true);
    } catch {
      Alert.alert('Payment details', message);
    }
  };

  const handleSessionPress = (sessionRow: SubscriptionCheckoutSession) => {
    Alert.alert(
      `${sessionRow.target_plan_code.toUpperCase()} (${sessionRow.billing_cycle})`,
      `Amount: ${formatCurrency(sessionRow.amount_php)}\nStatus: ${sessionRow.status}\nDate: ${formatDate(sessionRow.paid_at || sessionRow.created_at)}`
    );
  };

  return (
    <View style={styles.root}>
      <Screen
        backgroundColor="#FFFFFF"
        refreshing={refreshing}
        onRefresh={onRefresh}
        style={styles.screenContent}
        fixedHeader={
          <View style={styles.pageHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={8}
              onPress={() => goBackOrReplace('/(tabs)/more')}
              style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
            >
              <Ionicons name="chevron-back" size={22} color={colors.ink} />
            </Pressable>
            <Text pointerEvents="none" style={styles.pageTitle}>
              Plan & Billing
            </Text>
            <View style={styles.headerSpacer} />
          </View>
        }
      >
        {/* Billing Notification Banner */}
        {subscriptionAlert ? (
          <Card
            style={[
              styles.alertCard,
              subscriptionAlert.level === 'urgent' ? styles.alertUrgent : styles.alertWarning,
            ]}
          >
            <View style={styles.alertRow}>
              <View
                style={[
                  styles.alertIcon,
                  { backgroundColor: subscriptionAlert.level === 'urgent' ? colors.coralSoft : colors.peach },
                ]}
              >
                <Ionicons
                  name={subscriptionAlert.level === 'urgent' ? 'alert-circle' : 'notifications'}
                  size={18}
                  color={subscriptionAlert.level === 'urgent' ? colors.danger : colors.warning}
                />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.alertTitle}>{subscriptionAlert.title}</Text>
                <Text style={styles.alertMessage}>{subscriptionAlert.message}</Text>
              </View>
            </View>
            <Button
              label={subscriptionAlert.ctaLabel}
              icon="wallet-outline"
              compact
              onPress={() => {
                if (currentPlanObj) openPaymentSheet(currentPlanObj);
              }}
            />
          </Card>
        ) : null}

        {/* Current Plan Card */}
        <Card style={styles.currentCard}>
          <View style={styles.rowBetween}>
            <View style={{ gap: 2 }}>
              <Text style={styles.mutedSmall}>Current plan</Text>
              <Text style={styles.currentPlanName}>{subscription?.plan_name || currentPlanObj?.name || 'Starter'}</Text>
            </View>
            <StatusBadge status={subscription?.status || 'active'} />
          </View>

          <View style={styles.currentMetaGrid}>
            <View style={styles.currentMetaBox}>
              <Text style={styles.mutedSmall}>Rate</Text>
              <Text style={styles.currentMetaVal}>
                {formatCurrency(subscription?.amount_php ?? currentPlanObj?.monthly_price_php ?? 249)}
                <Text style={styles.mutedSmall}>/{subscription?.billing_cycle === 'annual' ? 'yr' : 'mo'}</Text>
              </Text>
            </View>
            <View style={styles.currentMetaBox}>
              <Text style={styles.mutedSmall}>Billing method</Text>
              <Text style={styles.currentMetaVal}>Manual (₱0 fee)</Text>
            </View>
          </View>

          <View style={styles.currentMetaBox}>
            <Text style={styles.mutedSmall}>Next billing date</Text>
            <Text style={styles.currentMetaVal}>{nextDue ? formatDate(nextDue) : 'Monthly cycle'}</Text>
          </View>

          <View style={styles.currentActionRow}>
            {Number(subscription?.amount_php ?? currentPlanObj?.monthly_price_php ?? 0) > 0 && currentPlanObj ? (
              <View style={{ flex: 1 }}>
                <Button
                  label="Settle manually"
                  icon="wallet-outline"
                  compact
                  onPress={() => openPaymentSheet(currentPlanObj)}
                />
              </View>
            ) : null}
            <Button
              label={refreshing ? 'Refreshing…' : 'Refresh'}
              icon="refresh-outline"
              secondary
              compact
              disabled={refreshing}
              onPress={() => void onRefresh()}
            />
          </View>
        </Card>

        {/* Billing Cycle Switch */}
        <SegmentedControl
          value={cycle}
          onChange={setCycle}
          items={[
            { value: 'monthly', label: 'Monthly' },
            { value: 'annual', label: 'Annual', badge: '-17%' },
          ]}
        />

        {/* Plans List */}
        <View style={styles.plansStack}>
          {plansToShow.map((plan) => {
            const isCurrent = plan.code === currentCode;
            const price = cycle === 'annual' ? plan.annual_price_php : plan.monthly_price_php;
            const isFree = price <= 0;
            const isUpgrade =
              !isCurrent &&
              price > (cycle === 'annual' ? currentPlanObj?.annual_price_php ?? 0 : currentPlanObj?.monthly_price_php ?? 0);
            return (
              <Card key={plan.code} style={[styles.planCard, isCurrent && styles.planCardCurrent]}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={styles.planTitleRow}>
                      <Text style={styles.planName}>{plan.name}</Text>
                      {isCurrent ? <StatusBadge status="active" /> : null}
                    </View>
                    <Text style={styles.mutedSmall}>{plan.description}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    {cycle === 'annual' && plan.monthly_price_php > 0 && plan.annual_price_php < plan.monthly_price_php * 12 && (
                      <View style={styles.savePillRow}>
                        <Text style={styles.strikeAnnualPrice}>
                          {formatCurrency(plan.monthly_price_php * 12)}
                        </Text>
                        <View style={styles.saveBadge}>
                          <Text style={styles.saveBadgeText}>Save 17%</Text>
                        </View>
                      </View>
                    )}
                    <Text style={styles.planPrice}>{formatCurrency(price)}</Text>
                    <Text style={styles.mutedSmall}>
                      /{cycle === 'annual' ? 'year' : 'month'}
                      {cycle === 'annual' && price > 0 ? ` (${formatCurrency(Math.round(price / 12))}/mo)` : ''}
                    </Text>
                  </View>
                </View>

                <View style={styles.featureList}>
                  {plan.features.map((feat) => (
                    <View key={feat} style={styles.featureRow}>
                      <Ionicons name="checkmark-circle" size={16} color={colors.success} />
                      <Text style={styles.featureText}>{feat}</Text>
                    </View>
                  ))}
                </View>

                {isCurrent ? (
                  isFree ? (
                    <Button label="Current plan" icon="checkmark" secondary compact disabled onPress={() => {}} />
                  ) : (
                    <Button
                      label="Renew / pay manually"
                      icon="wallet-outline"
                      secondary
                      compact
                      onPress={() => openPaymentSheet(plan)}
                    />
                  )
                ) : isFree ? (
                  <Button
                    label="Free tier"
                    icon="checkmark-circle-outline"
                    secondary
                    compact
                    disabled
                    onPress={() => {}}
                  />
                ) : (
                  <Button
                    label={isUpgrade ? `Upgrade to ${plan.name}` : `Switch to ${plan.name}`}
                    icon="arrow-up-circle-outline"
                    compact
                    onPress={() => openPaymentSheet(plan)}
                  />
                )}
              </Card>
            );
          })}
        </View>

        {/* Payment History */}
        <NativeListGroup title="Payment history">
          {checkoutSessions.length === 0 ? (
            <View style={{ padding: space.lg }}>
              <Text style={styles.mutedSmall}>
                Payments confirmed by Bookora PH appear here once activated.
              </Text>
            </View>
          ) : (
            checkoutSessions.map((row, idx) => (
              <NativeListRow
                key={row.id}
                first={idx === 0}
                icon={row.status === 'paid' ? 'checkmark-circle-outline' : 'receipt-outline'}
                iconBg={row.status === 'paid' ? colors.mint : row.status === 'pending' ? colors.peach : colors.coralSoft}
                iconColor={row.status === 'paid' ? colors.success : row.status === 'pending' ? colors.warning : colors.danger}
                title={`${row.target_plan_code.toUpperCase()} · ${formatCurrency(row.amount_php)}`}
                subtitle={`${row.billing_cycle} · ${formatDate(row.paid_at || row.created_at)}`}
                badge={row.status}
                chevron={false}
                onPress={() => handleSessionPress(row)}
              />
            ))
          )}
        </NativeListGroup>
      </Screen>

      {/* Manual Subscription Payment Sheet */}
      <Modal
        visible={Boolean(selectedPlan)}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSelectedPlan(null)}
      >
        <SafeAreaView style={styles.modalSafe}>
          <View style={styles.drawerNav}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              onPress={() => setSelectedPlan(null)}
              hitSlop={8}
              style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
            >
              <Ionicons name="chevron-back" size={22} color={colors.ink} />
            </Pressable>
            <Text style={styles.drawerTitle}>Manual payment</Text>
            <View style={styles.headerSpacer} />
          </View>

          {selectedPlan && (
            <ScrollView contentContainerStyle={styles.modalScroll} showsVerticalScrollIndicator={false}>
              <Card style={styles.checkoutSummary}>
                <Text style={styles.mutedSmall}>Bookora PH · Manual Settlement</Text>
                <Text style={styles.checkoutPlanTitle}>{selectedPlan.name} Plan</Text>
                <Text style={styles.checkoutAmount}>{formatCurrency(selectedPrice)}</Text>
                <Text style={styles.mutedSmall}>
                  Exact amount · ₱0 gateway fee · Billed {cycle === 'annual' ? 'annually' : 'monthly'}
                </Text>
              </Card>

              <NativeListGroup title="Payment details">
                <NativeListRow
                  first
                  icon="layers-outline"
                  iconBg={colors.coralSoft}
                  iconColor={colors.coral}
                  title="Plan"
                  value={`${selectedPlan.name} (${cycle === 'annual' ? 'Annual' : 'Monthly'})`}
                  chevron={false}
                />
                <NativeListRow
                  icon="cash-outline"
                  iconBg={colors.mint}
                  iconColor={colors.success}
                  title="Exact amount due"
                  value={formatCurrency(selectedPrice)}
                  chevron={false}
                />
                <NativeListRow
                  icon="pricetag-outline"
                  iconBg={colors.sky}
                  iconColor={colors.skyInk}
                  title="Reference code"
                  value={paymentReference}
                  chevron={false}
                />
              </NativeListGroup>

              <Card style={styles.cardGap}>
                <Text style={styles.cardTitle}>Choose transfer method</Text>
                <View style={styles.channelsRow}>
                  {MANUAL_BILLING_CHANNELS.map((ch) => {
                    const active = ch.id === selectedChannel;
                    return (
                      <Pressable
                        key={ch.id}
                        onPress={() => setSelectedChannel(ch.id)}
                        style={({ pressed }) => [
                          styles.channelPill,
                          active && styles.channelPillActive,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Ionicons
                          name={CHANNEL_ICONS[ch.id]}
                          size={14}
                          color={active ? colors.coral : colors.ink}
                        />
                        <Text style={[styles.channelText, active && styles.channelTextActive]}>
                          {ch.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={styles.mutedSmall}>{activeChannelObj.note}</Text>

                {activeAccountDetails.name || activeAccountDetails.number || activeAccountDetails.qrUrl ? (
                  <View style={styles.accountBox}>
                    {activeAccountDetails.bankLabel ? (
                      <Text style={styles.accountBankLabel}>{activeAccountDetails.bankLabel}</Text>
                    ) : null}
                    {activeAccountDetails.name ? (
                      <Text style={styles.accountName}>{activeAccountDetails.name}</Text>
                    ) : null}
                    {activeAccountDetails.number ? (
                      <Pressable
                        onPress={() => void copyAccountNumber()}
                        style={({ pressed }) => [styles.accountNumberRow, pressed && styles.pressed]}
                      >
                        <Text style={styles.accountNumber}>{activeAccountDetails.number}</Text>
                        <Ionicons name="copy-outline" size={16} color={colors.coral} />
                      </Pressable>
                    ) : null}
                    {activeAccountDetails.qrUrl ? (
                      <View style={styles.qrBox}>
                        <Image
                          source={{ uri: activeAccountDetails.qrUrl }}
                          style={styles.qrImage}
                          contentFit="contain"
                        />
                        <Text style={styles.mutedSmall}>Scan QR code to pay {formatCurrency(selectedPrice)}</Text>
                      </View>
                    ) : null}
                  </View>
                ) : (
                  <Text style={styles.mutedSmall}>
                    Contact Bookora PH support to get the latest {activeChannelObj.label} transfer details.
                  </Text>
                )}
              </Card>

              <Card style={styles.cardGap}>
                <Text style={styles.cardTitle}>How to activate your plan</Text>
                <View style={styles.stepRow}>
                  <View style={styles.stepDot}><Text style={styles.stepDotText}>1</Text></View>
                  <Text style={styles.stepText}>
                    Transfer exactly {formatCurrency(selectedPrice)} via {activeChannelObj.label}
                    {activeAccountDetails.number ? ` (${activeAccountDetails.number})` : ''}.
                  </Text>
                </View>
                <View style={styles.stepRow}>
                  <View style={styles.stepDot}><Text style={styles.stepDotText}>2</Text></View>
                  <Text style={styles.stepText}>
                    Copy your payment details below and send it with your transfer screenshot
                    {platformBilling.support_contact ? ` to ${platformBilling.support_contact}` : ' to Bookora PH support'}.
                  </Text>
                </View>
                <View style={styles.stepRow}>
                  <View style={styles.stepDot}><Text style={styles.stepDotText}>3</Text></View>
                  <Text style={styles.stepText}>
                    {platformBilling.instructions ||
                      'Once confirmed, your subscription updates automatically — tap Refresh anytime to check.'}
                  </Text>
                </View>
                {/^https?:\/\//i.test(platformBilling.support_contact || '') ? (
                  <Button
                    label="Open support link to send receipt"
                    icon="open-outline"
                    secondary
                    compact
                    onPress={() => void openExternalLink(platformBilling.support_contact)}
                  />
                ) : null}
              </Card>

              <View style={styles.checkoutActions}>
                <Button
                  label={copiedRef ? 'Payment details copied' : 'Copy payment details'}
                  icon={copiedRef ? 'checkmark-circle-outline' : 'copy-outline'}
                  onPress={() => void copyOrShareDetails('copy')}
                />
                <Button
                  label="Share details to send receipt"
                  icon="share-outline"
                  secondary
                  onPress={() => void copyOrShareDetails('share')}
                />
              </View>
            </ScrollView>
          )}
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  screenContent: {
    paddingTop: space.lg,
  },
  savePillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  strikeAnnualPrice: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.muted,
    textDecorationLine: 'line-through',
  },
  saveBadge: {
    backgroundColor: colors.mint,
    borderRadius: radius.pill,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  saveBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.success,
  },
  pageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageTitle: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  headerSpacer: { width: 38 },
  pressed: { opacity: 0.72 },
  alertCard: { gap: 12 },
  alertUrgent: { borderColor: '#F5C4BE', backgroundColor: '#FFF7F6' },
  alertWarning: { borderColor: '#F6DFC0', backgroundColor: '#FFFDF8' },
  alertRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  alertIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  alertTitle: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  alertMessage: { color: colors.muted, fontSize: 12.5, lineHeight: 18 },
  currentCard: { gap: 12 },
  currentActionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  mutedSmall: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  currentPlanName: { color: colors.ink, fontSize: 22, fontWeight: '800' },
  currentMetaGrid: { flexDirection: 'row', gap: 10 },
  currentMetaBox: {
    flex: 1,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.surfaceMuted,
    gap: 2,
  },
  currentMetaVal: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  plansStack: { gap: 12 },
  planCard: { gap: 12 },
  planCardCurrent: { borderColor: colors.coral, borderWidth: 1.5 },
  planTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  planName: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  planPrice: { color: colors.ink, fontSize: 20, fontWeight: '800' },
  featureList: { gap: 6 },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  featureText: { color: colors.ink, fontSize: 13, flex: 1 },
  modalSafe: { flex: 1, backgroundColor: '#FFFFFF' },
  drawerNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    backgroundColor: '#FFFFFF',
  },
  drawerTitle: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  modalScroll: { padding: space.lg, gap: space.md, paddingBottom: 60 },
  checkoutSummary: { alignItems: 'center', gap: 4, paddingVertical: 18 },
  checkoutPlanTitle: { color: colors.ink, fontSize: 20, fontWeight: '800' },
  checkoutAmount: { color: colors.coral, fontSize: 32, fontWeight: '800', marginTop: 4 },
  cardGap: { gap: 10 },
  cardTitle: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  channelsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  channelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceMuted,
  },
  channelPillActive: {
    borderColor: colors.coral,
    backgroundColor: colors.coralSoft,
  },
  channelText: { color: colors.ink, fontSize: 12, fontWeight: '600' },
  channelTextActive: { color: colors.coral, fontWeight: '700' },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  stepDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.coralSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepDotText: { color: colors.coral, fontSize: 11, fontWeight: '800' },
  stepText: { flex: 1, color: colors.ink, fontSize: 13, lineHeight: 19 },
  checkoutActions: { gap: 10 },
  accountBox: {
    marginTop: 4,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#FAFAFB',
    gap: 6,
  },
  accountBankLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  accountName: { fontSize: 14, fontWeight: '700', color: colors.ink },
  accountNumberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.line,
  },
  accountNumber: { fontSize: 15, fontWeight: '800', color: colors.ink },
  qrBox: {
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.line,
  },
  qrImage: { width: 210, height: 210, borderRadius: 8 },
});
