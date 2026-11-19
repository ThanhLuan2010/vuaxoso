import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Text,
  View,
  StatusBar,
  ActivityIndicator,
  RefreshControl,
  FlatList,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { COLORS } from '../../theme/theme';
import { useMyOrdersQuery } from '../../hooks/queries';
import { styles } from './historyStyles';
import HistoryTabs from './components/HistoryTabs';
import HistoryFilters from './components/HistoryFilters';
import HistoryTicketCard from './components/HistoryTicketCard';

const TAB_STATUS_MAP: Record<string, string> = {
  'Chờ in': 'pending',
  'Hoàn thành': 'completed',
  'Vé huỷ': 'cancelled',
};

const FILTER_MAP: Record<string, string[]> = {
  Vietlott: ['keno', 'bao_keno', 'power_655', 'mega_645', 'max_3d', 'max_3d_pro', 'max_4d', 'lotto_535', 'lotto_570'],
  'Điện toán': ['loto_235', 'loto_cap', 'dientoan_636', 'bao_loto_2', 'than_tai_4', 'bao_636', 'truot_loto'],
  'Kiến Thiết': ['kienthiet', 'kienthiet_MB', 'kienthiet_MN', 'kienthiet_MT'],
  'Lô Đề': ['xoso_3mien', 'lode', 'MB', 'MT', 'MN', 'mb', 'mt', 'mn', 'lode_3mien'],
};

const isOrderSettled = (order: any): boolean => {
  if (!order) return false;
  // 1. Backend đã cập nhật trạng thái completed
  if (order.status === 'completed') return true;

  // 2. Vé trúng thưởng hoặc đã có tiền thưởng
  if (order.isWinner === true || (order.prizeAmount != null && Number(order.prizeAmount) > 0)) {
    return true;
  }

  // 3. Đã có dãy số trúng thưởng winningNumbers
  if (Array.isArray(order.winningNumbers) && order.winningNumbers.length > 0) {
    return true;
  }

  // 4. Kỳ quay đính kèm đã hoàn thành
  if (order.draw?.status === 'completed' || (Array.isArray(order.draw?.winningNumbers) && order.draw.winningNumbers.length > 0)) {
    return true;
  }

  const now = Date.now();

  // 5. Kiểm tra thời gian đóng kỳ quay nếu có
  if (order.draw?.closeTime && new Date(order.draw.closeTime).getTime() <= now) {
    return true;
  }

  // 6. Kiểm tra theo ngày quay thưởng drawDate
  if (order.drawDate) {
    const cleanDateStr = String(order.drawDate).replace(/^Kỳ\s*#*\d+\s*[-–]\s*/i, '').trim();
    const dateMatch = cleanDateStr.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    if (dateMatch) {
      const day = parseInt(dateMatch[1], 10);
      const month = parseInt(dateMatch[2], 10);
      const year = parseInt(dateMatch[3], 10);

      let closeHour = 18;
      let closeMinute = 30;
      const gType = (order.gameType || '').toLowerCase();
      const pName = (order.provinceName || '').toLowerCase();

      // Giờ xổ đài Miền Nam: 16:15
      if (
        ['mn', 'lode_mn'].includes(gType) ||
        pName.includes('vĩnh long') || pName.includes('bình dương') || pName.includes('trà vinh') ||
        pName.includes('tp.hcm') || pName.includes('hồ chí minh') || pName.includes('tiền giang') ||
        pName.includes('kiên giang') || pName.includes('đà lạt') || pName.includes('đồng tháp') ||
        pName.includes('cà mau') || pName.includes('bến tre') || pName.includes('vũng tàu') ||
        pName.includes('bạc liêu') || pName.includes('đồng nai') || pName.includes('cần thơ') ||
        pName.includes('sóc trăng') || pName.includes('tây ninh') || pName.includes('an giang') ||
        pName.includes('bình thuận') || pName.includes('long an') || pName.includes('hậu giang') ||
        pName.includes('bình phước')
      ) {
        closeHour = 16;
        closeMinute = 15;
      } else if (['mt', 'lode_mt'].includes(gType)) {
        // Giờ xổ đài Miền Trung: 17:15
        closeHour = 17;
        closeMinute = 15;
      } else if (['mb', 'lode_mb'].includes(gType)) {
        // Giờ xổ đài Miền Bắc: 18:15
        closeHour = 18;
        closeMinute = 15;
      }

      // Giờ xổ theo múi giờ Việt Nam (UTC+7)
      const drawCutoff = new Date(Date.UTC(year, month - 1, day, closeHour - 7, closeMinute, 0)).getTime();
      if (now >= drawCutoff) {
        return true;
      }
    }
  }

  return false;
};

export default function HistoryScreen({ route }: any) {
  const insets = useSafeAreaInsets();
  const initialTab = route?.params?.initialTab || 'Chờ in';

  const [activeTab, setActiveTab] = useState(initialTab);
  const [activeFilter, setActiveFilter] = useState('Tất cả');
  const [page, setPage] = useState(1);
  const [accumulatedOrders, setAccumulatedOrders] = useState<any[]>([]);

  // Khi ở tab 'Vé huỷ', lọc riêng cancelled; còn lại lấy toàn bộ đơn để phân loại chuẩn xác theo thời gian & kết quả
  const statusParam = activeTab === 'Vé huỷ' ? 'cancelled' : undefined;
  const gameType = activeFilter !== 'Tất cả' ? FILTER_MAP[activeFilter]?.join(',') : undefined;

  // React Query cached query
  const {
    data: ordersData,
    isLoading,
    isFetching,
    refetch,
  } = useMyOrdersQuery({
    status: statusParam,
    gameType,
    page,
    limit: 20,
  });

  // Handle pagination accumulation
  useEffect(() => {
    if (!ordersData) return;
    if (page === 1) {
      setAccumulatedOrders(ordersData);
    } else if (ordersData.length > 0) {
      setAccumulatedOrders((prev) => {
        const existingIds = new Set(prev.map((o) => o._id || o.orderId));
        const filteredNew = ordersData.filter((o) => !existingIds.has(o._id || o.orderId));
        if (filteredNew.length === 0) return prev;
        return [...prev, ...filteredNew];
      });
    }
  }, [ordersData, page]);

  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch])
  );

  const onRefresh = useCallback(() => {
    setPage(1);
    refetch();
  }, [refetch]);

  const handleLoadMore = () => {
    if (!isFetching && ordersData && ordersData.length === 20) {
      setPage((prev) => prev + 1);
    }
  };

  const hasMore = ordersData ? ordersData.length === 20 : false;
  const rawDisplayedOrders = (page === 1 && ordersData) ? ordersData : accumulatedOrders;

  // Lọc chuẩn xác theo trạng thái backend & kết quả kỳ quay thực tế
  const displayedOrders = useMemo(() => {
    return rawDisplayedOrders.filter((order: any) => {
      if (order.status === 'cancelled') {
        return activeTab === 'Vé huỷ';
      }
      const isSettled = isOrderSettled(order);
      if (activeTab === 'Chờ in') {
        return !isSettled;
      }
      if (activeTab === 'Hoàn thành') {
        return isSettled;
      }
      return false;
    });
  }, [rawDisplayedOrders, activeTab]);

  const renderFooter = () => {
    if (isFetching && page > 1) {
      return (
        <View style={{ paddingVertical: 16, alignItems: 'center' }}>
          <ActivityIndicator size="small" color={COLORS.primary} />
          <Text style={{ color: COLORS.gray500, fontSize: 12, marginTop: 4 }}>Đang tải thêm...</Text>
        </View>
      );
    }
    if (!hasMore && displayedOrders.length > 0) {
      return (
        <View style={{ paddingVertical: 16, alignItems: 'center' }}>
          <Text style={{ color: COLORS.gray400, fontSize: 12 }}>Đã hiển thị tất cả đơn hàng</Text>
        </View>
      );
    }
    return <View style={{ height: 30 }} />;
  };

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top, 16) }]}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFF" />
      <Text style={styles.headerTitle}>Lịch sử</Text>

      <HistoryTabs
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (activeTab !== tab) {
            setActiveTab(tab);
            setPage(1);
            setAccumulatedOrders([]);
          }
        }}
      />

      <View style={{ height: 8, backgroundColor: '#F1F5F9' }} />

      <HistoryFilters
        activeFilter={activeFilter}
        onSelectFilter={(filter) => {
          if (activeFilter !== filter) {
            setActiveFilter(filter);
            setPage(1);
            setAccumulatedOrders([]);
          }
        }}
      />

      {isLoading && page === 1 && displayedOrders.length === 0 ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : displayedOrders.length === 0 ? (
        <ScrollView
          contentContainerStyle={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}
          refreshControl={<RefreshControl refreshing={isFetching && page === 1} onRefresh={onRefresh} colors={[COLORS.primary]} />}
        >
          <Text style={{ color: COLORS.gray500, fontSize: 14 }}>Không có dữ liệu</Text>
        </ScrollView>
      ) : (
        <FlatList
          data={displayedOrders}
          keyExtractor={(item, index) => item._id || item.orderId || `${index}`}
          renderItem={({ item, index }) => (
            <HistoryTicketCard
              ticket={item}
              index={index}
              prevTicket={index > 0 ? displayedOrders[index - 1] : undefined}
            />
          )}
          contentContainerStyle={styles.listContainer}
          showsVerticalScrollIndicator={false}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.3}
          ListFooterComponent={renderFooter}
          refreshControl={
            <RefreshControl refreshing={isFetching && page === 1} onRefresh={onRefresh} colors={[COLORS.primary]} />
          }
        />
      )}
    </View>
  );
}
