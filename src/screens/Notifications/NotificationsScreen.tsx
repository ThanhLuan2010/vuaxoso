import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  SectionList,
  TouchableOpacity,
  StatusBar,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { ChevronLeft, ShoppingBag, Trophy, Wallet } from 'lucide-react-native';
import { useAppStore } from '../../store/useAppStore';
import { COLORS, TYPOGRAPHY, SPACING, SHADOWS, BORDER_RADIUS } from '../../theme/theme';
import api from '../../services/api';
import { useMyNotificationsQuery } from '../../hooks/queries';

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  time: string;
  type: 'order' | 'win' | 'deposit' | 'promo';
  orderId?: string; // Used for order redirection
  isRead?: boolean;
}

interface NotificationSection {
  title: string;
  data: NotificationItem[];
}

export default function NotificationsScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { markAllNotificationsAsRead, clearNotifications } = useAppStore();
  const [notificationData, setNotificationData] = useState<NotificationSection[]>([]);
  const [allNotifications, setAllNotifications] = useState<any[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const groupNotifications = (list: any[]) => {
    const groups: Record<string, { dateTimestamp: number; items: (NotificationItem & { createdAtMs: number })[] }> = {};
    const seenIds = new Set<string>();

    list.forEach((n: any) => {
      const id = String(n._id || n.id || '');
      if (id && seenIds.has(id)) return;
      if (id) seenIds.add(id);

      const dateObj = new Date(n.createdAt);
      const createdAtMs = dateObj.getTime();
      const dateStr = `${String(dateObj.getDate()).padStart(2, '0')}/${String(dateObj.getMonth() + 1).padStart(2, '0')}/${dateObj.getFullYear()}`;
      const timeStr = `${String(dateObj.getHours()).padStart(2, '0')}:${String(dateObj.getMinutes()).padStart(2, '0')}:${String(dateObj.getSeconds()).padStart(2, '0')}`;
      
      const fullText = `${n.title || ''} ${n.body || ''}`;
      const codeMatch = fullText.match(/\(#([a-zA-Z0-9_-]+)\)/)?.[1]
        || fullText.match(/mã đơn(?: hàng)?\s*#?([a-zA-Z0-9_-]+)/i)?.[1]
        || fullText.match(/đơn(?: hàng)?\s*#?([a-zA-Z0-9_-]+)/i)?.[1]
        || fullText.match(/ORD_[\w-]+/)?.[0]
        || fullText.match(/#([a-zA-Z0-9_-]+)/)?.[1];

      const rawOrderId = n.orderId || n.data?.orderId || n.order?._id || n.order?.orderId || n.metadata?.orderId || codeMatch;

      const item: NotificationItem & { createdAtMs: number } = {
        id: id || `${createdAtMs}_${Math.random()}`,
        title: n.title,
        body: n.body,
        time: timeStr,
        type: n.type,
        orderId: rawOrderId,
        isRead: n.isRead,
        createdAtMs,
      };

      if (!groups[dateStr]) {
        // Compute start of day timestamp for clean date group ordering
        const startOfDay = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate()).getTime();
        groups[dateStr] = { dateTimestamp: startOfDay, items: [] };
      }
      groups[dateStr].items.push(item);
    });

    // Sắp xếp các ngày từ mới nhất đến cũ nhất
    const sortedDateKeys = Object.keys(groups).sort((a, b) => groups[b].dateTimestamp - groups[a].dateTimestamp);

    return sortedDateKeys.map((k) => {
      // Trong từng ngày, sắp xếp thông báo từ mới nhất đến cũ nhất
      const sortedItems = [...groups[k].items].sort((a, b) => b.createdAtMs - a.createdAtMs);
      return {
        title: k,
        data: sortedItems.map(({ createdAtMs, ...rest }) => rest)
      };
    });
  };

  const {
    data: rawNotifsData,
    isLoading,
    isFetching,
    refetch,
  } = useMyNotificationsQuery(page, 10);

  useEffect(() => {
    let notifications = rawNotifsData;
    if (rawNotifsData && Array.isArray(rawNotifsData.data)) {
      notifications = rawNotifsData.data;
    } else if (!Array.isArray(notifications)) {
      notifications = [];
    }

    if (page === 1) {
      setAllNotifications(notifications);
      setNotificationData(groupNotifications(notifications));
    } else if (notifications.length > 0) {
      setAllNotifications((prev) => {
        const existingIds = new Set(prev.map((p: any) => String(p._id || p.id)));
        const newItems = notifications.filter((n: any) => !existingIds.has(String(n._id || n.id)));
        const combined = [...prev, ...newItems];
        setNotificationData(groupNotifications(combined));
        return combined;
      });
    }
    setHasMore(notifications.length === 10);
  }, [rawNotifsData]);

  useFocusEffect(
    React.useCallback(() => {
      setPage(1);
      refetch();
      markAllNotificationsAsRead();
    }, [markAllNotificationsAsRead, refetch])
  );

  const onRefresh = React.useCallback(() => {
    setPage(1);
    refetch();
    markAllNotificationsAsRead();
  }, [markAllNotificationsAsRead, refetch]);

  const handleLoadMore = () => {
    if (!isFetching && hasMore) {
      setPage((prev) => prev + 1);
    }
  };


  const handleNotificationPress = (item: NotificationItem) => {
    const fullText = `${item.title || ''} ${item.body || ''}`;
    const codeMatch = fullText.match(/\(#([a-zA-Z0-9_-]+)\)/)?.[1]
      || fullText.match(/mã đơn(?: hàng)?\s*#?([a-zA-Z0-9_-]+)/i)?.[1]
      || fullText.match(/đơn(?: hàng)?\s*#?([a-zA-Z0-9_-]+)/i)?.[1]
      || fullText.match(/ORD_[\w-]+/)?.[0]
      || fullText.match(/#([a-zA-Z0-9_-]+)/)?.[1];

    const rawTargetId = item.orderId || codeMatch;
    const targetOrderId = rawTargetId ? String(rawTargetId).replace(/^#/, '').trim() : '';
    if (targetOrderId) {
      navigation.navigate('HistoryDetail', { orderId: targetOrderId });
      return;
    }

    if (item.type === 'win' || item.type === 'order' || fullText.toLowerCase().includes('trúng') || fullText.toLowerCase().includes('vé')) {
      navigation.navigate('MainTabs', {
        screen: 'History',
        params: { initialTab: 'Hoàn thành' }
      });
    }
  };

  const renderHeader = () => (
    <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) }]}>
      <TouchableOpacity style={styles.headerBtn} onPress={() => navigation.goBack()}>
        <ChevronLeft size={24} color="#0A3B7C" />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>Thông Báo</Text>
      <View style={styles.headerBtn} />
    </View>
  );



  const renderIcon = (type: string) => {
    switch (type) {
      case 'order':
        return (
          <View style={styles.iconWrapperGreen}>
            <ShoppingBag size={14} color="#FFF" />
          </View>
        );
      case 'win':
        return (
          <View style={styles.iconWrapperTransparent}>
            <Trophy size={20} color="#FF3B30" />
          </View>
        );
      case 'deposit':
        return (
          <View style={styles.iconWrapperGreenSolid}>
            <Wallet size={14} color="#FFF" />
          </View>
        );
      default:
        return null;
    }
  };

  const renderItem = ({ item }: { item: NotificationItem }) => {
    const isPromo = item.type === 'promo';
    
    return (
      <TouchableOpacity 
        style={styles.card} 
        activeOpacity={0.7}
        onPress={() => handleNotificationPress(item)}
      >
        {!isPromo && (
          <View style={styles.iconContainer}>
            {renderIcon(item.type)}
          </View>
        )}
        
        <View style={styles.contentContainer}>
          <Text style={styles.title}>{item.title}</Text>
          <Text style={styles.body}>{item.body}</Text>
          <Text style={styles.time}>{item.time}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderSectionHeader = ({ section: { title } }: any) => (
    <Text style={styles.sectionTitle}>{title}</Text>
  );

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFF" />
      {renderHeader()}

      {isLoading && page === 1 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#0A3B7C" />
        </View>
      ) : notificationData.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>Bạn chưa có thông báo nào.</Text>
        </View>
      ) : (
        <SectionList
          sections={notificationData}
          keyExtractor={(item, index) => item.id || `${index}`}
          renderItem={renderItem}
          renderSectionHeader={renderSectionHeader}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.3}
          ListFooterComponent={
            isFetching && page > 1 ? (
              <View style={{ paddingVertical: 14, alignItems: 'center' }}>
                <ActivityIndicator size="small" color="#0A3B7C" />
              </View>
            ) : !hasMore && notificationData.length > 0 ? (
              <View style={{ paddingVertical: 14, alignItems: 'center' }}>
                <Text style={{ color: COLORS.gray400, fontSize: 12, textAlign: 'center' }}>
                  Đã tải hết thông báo
                </Text>
              </View>
            ) : null
          }
          refreshControl={
            <RefreshControl refreshing={isFetching && page === 1} onRefresh={onRefresh} colors={[COLORS.primary]} />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingBottom: 12,
    backgroundColor: '#FFF',
  },
  headerBtn: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: TYPOGRAPHY.fontWeight.bold,
    color: '#0A3B7C',
  },
  listContent: {
    padding: SPACING.md,
    paddingBottom: SPACING.xxxl,
  },
  sectionTitle: {
    fontSize: 12,
    color: COLORS.gray500,
    marginBottom: 8,
    marginTop: 8,
  },
  card: {
    flexDirection: 'row',
    backgroundColor: '#FFF',
    borderRadius: BORDER_RADIUS.sm,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    ...SHADOWS.light,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  iconContainer: {
    width: 24,
    alignItems: 'center',
    marginRight: SPACING.sm,
    paddingTop: 2,
  },
  // Icon variants
  iconWrapperGreen: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#00A859',
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconWrapperTransparent: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconWrapperGreenSolid: {
    width: 20,
    height: 20,
    borderRadius: 4,
    backgroundColor: '#00A859',
    justifyContent: 'center',
    alignItems: 'center',
  },
  contentContainer: {
    flex: 1,
  },
  title: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#0A3B7C',
    marginBottom: 4,
  },
  body: {
    fontSize: 13,
    color: COLORS.textDark,
    lineHeight: 18,
    marginBottom: 8,
  },
  time: {
    fontSize: 11,
    color: COLORS.gray500,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyText: {
    fontSize: 14,
    color: COLORS.gray500,
  },
});
