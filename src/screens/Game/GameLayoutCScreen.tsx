import Toast from 'react-native-toast-message';
import { ArrowLeft, Search, Clock } from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  Modal,
  Image,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../../services/api';
import { useAppStore } from '../../store/useAppStore';
import {
  PaperTicket,
  PROVINCE_SCHEDULES,
  ProvinceItem
} from '../../utils/constants';
import { getCutoffFromGames } from '../../utils/scheduleUtils';
import { COLORS } from '../../theme/theme';

// ------------------------------------------------------------
// Helpers: get region label from province id
// ------------------------------------------------------------
const getRegionLabel = (region?: string): string => {
  if (region === 'MB') return 'KIẾN THIẾT MIỀN BẮC';
  if (region === 'MT') return 'KIẾN THIẾT MIỀN TRUNG';
  if (region === 'MN') return 'KIẾN THIẾT MIỀN NAM';
  return 'XỔ SỐ KIẾN THIẾT';
};

// ------------------------------------------------------------
// Province logo – red circle with yellow star (generic)
// ------------------------------------------------------------
const ProvinceLogo = ({ size = 22 }: { size?: number }) => (
  <View
    style={{
      width: size,
      height: size,
      borderRadius: size / 2,
      backgroundColor: '#E51F27',
      borderWidth: 1.5,
      borderColor: '#FFD700',
      justifyContent: 'center',
      alignItems: 'center',
    }}
  >
    <Text style={{ fontSize: size * 0.45, color: '#FFD700', fontWeight: 'bold' }}>★</Text>
  </View>
);

// ------------------------------------------------------------
// Diamond logo for special tickets
// ------------------------------------------------------------
const DiamondLogo = ({ size = 22 }: { size?: number }) => (
  <View
    style={{
      width: size,
      height: size,
      backgroundColor: '#FF6B00',
      borderWidth: 1,
      borderColor: '#FF8C00',
      justifyContent: 'center',
      alignItems: 'center',
      transform: [{ rotate: '45deg' }],
    }}
  >
    <Text
      style={{
        fontSize: size * 0.35,
        color: '#FFFFFF',
        fontWeight: 'bold',
        transform: [{ rotate: '-45deg' }],
      }}
    >
      ◆
    </Text>
  </View>
);

// ------------------------------------------------------------
// Normal ticket card (xNNNNN with multiplier superscript)
// ------------------------------------------------------------
const NormalTicketCard = React.memo(({
  ticket,
  isSelected,
  onPress,
}: {
  ticket: PaperTicket;
  isSelected: boolean;
  onPress: () => void;
}) => (
  <TouchableOpacity
    onPress={onPress}
    style={[
      styles.normalCard,
      isSelected && styles.normalCardSelected,
      ticket.sold && { opacity: 0.5 }
    ]}
    activeOpacity={0.8}
  >
    <View style={styles.normalCardInner}>
      <ProvinceLogo size={20} />
      <Text style={[styles.normalCardNumber, isSelected && styles.normalCardNumberSelected]}>
        {ticket.number}
      </Text>
      {ticket.multiplier != null && (
        <Text style={styles.normalCardMultiplier}>{ticket.multiplier}</Text>
      )}
    </View>
  </TouchableOpacity>
));

// ------------------------------------------------------------
// Special ticket card (NNNNNN with diamond, multiplier top-right)
// ------------------------------------------------------------
const SpecialTicketCard = React.memo(({
  ticket,
  isSelected,
  onPress,
}: {
  ticket: PaperTicket;
  isSelected: boolean;
  onPress: () => void;
}) => (
  <TouchableOpacity
    onPress={onPress}
    style={[
      styles.specialCard,
      isSelected && styles.specialCardSelected,
      ticket.sold && { opacity: 0.5 }
    ]}
    activeOpacity={0.8}
  >
    <DiamondLogo size={22} />
    <Text style={[styles.specialCardNumber, isSelected && styles.specialCardNumberSelected]}>
      {ticket.number}
    </Text>
    {ticket.multiplier != null && (
      <Text style={styles.specialCardMultiplier}>{ticket.multiplier}</Text>
    )}
  </TouchableOpacity>
));

// ============================================================
// Main Screen
// ============================================================
export default function GameLayoutCScreen({ route, navigation }: any) {
  const {
    provinceId,
    provinceName,
    drawDate,
    region: initialRegion,
    provinces: initialProvinces,
  } = route.params || {};
  const insets = useSafeAreaInsets();
  const addToCart = useAppStore((state) => state.addToCart);
  const kienThietSchedule = useAppStore((state) => state.kienThietSchedule);

  const detectRegion = (): 'MB' | 'MT' | 'MN' => {
    if (initialRegion) return initialRegion;

    if (kienThietSchedule && kienThietSchedule.length > 0) {
      for (const day of kienThietSchedule) {
        if (day.mb?.some((p: any) => p.id === provinceId)) return 'MB';
        if (day.mt?.some((p: any) => p.id === provinceId)) return 'MT';
        if (day.mn?.some((p: any) => p.id === provinceId)) return 'MN';
      }
    }

    for (const day of PROVINCE_SCHEDULES) {
      if (day.mb?.some((p: any) => p.id === provinceId)) return 'MB';
      if (day.mt?.some((p: any) => p.id === provinceId)) return 'MT';
      if (day.mn?.some((p: any) => p.id === provinceId)) return 'MN';
    }

    const lowerId = (provinceId || '').toLowerCase();
    const lowerName = (provinceName || '').toLowerCase();
    if (lowerId.includes('mb') || lowerName.includes('bắc') || lowerId === 'hn') return 'MB';
    if (lowerName.includes('trung')) return 'MT';
    return 'MN';
  };

  const resolvedRegion = initialRegion || detectRegion();

  // Collect all provinces in the same region on the same day
  const allProvinces: ProvinceItem[] = useMemo(() => {
    // 1. If passed via navigation params
    if (initialProvinces && initialProvinces.length > 0) {
      return initialProvinces.map((p: any) => ({
        ...p,
        region: p.region || resolvedRegion,
      }));
    }

    // 2. Try looking up in the store's kienThietSchedule
    if (kienThietSchedule && kienThietSchedule.length > 0) {
      const schedule = kienThietSchedule.find((s: any) => s.dateString === drawDate);
      if (schedule) {
        if (resolvedRegion === 'MB' && schedule.mb?.length) {
          return schedule.mb.map((p: any) => ({ ...p, region: 'MB' }));
        }
        if (resolvedRegion === 'MT' && schedule.mt?.length) {
          return schedule.mt.map((p: any) => ({ ...p, region: 'MT' }));
        }
        if (resolvedRegion === 'MN' && schedule.mn?.length) {
          return schedule.mn.map((p: any) => ({ ...p, region: 'MN' }));
        }
      }
    }

    // 3. Try looking up in static PROVINCE_SCHEDULES
    const schedule = PROVINCE_SCHEDULES.find((s) => s.dateString === drawDate);
    if (schedule) {
      const allLists = [...schedule.mb, ...schedule.mt, ...schedule.mn];
      const myProv = allLists.find((p) => p.id === provinceId);
      const r = myProv?.region || resolvedRegion;
      const regionList = r === 'MB' ? schedule.mb : r === 'MT' ? schedule.mt : schedule.mn;
      if (regionList && regionList.length > 0) return regionList;
    }

    return [{
      id: provinceId,
      name: provinceName,
      code: provinceName,
      region: resolvedRegion,
    }];
  }, [provinceId, provinceName, drawDate, resolvedRegion, initialProvinces, kienThietSchedule]);

  const regionLabel = getRegionLabel(resolvedRegion || (allProvinces.length > 0 ? allProvinces[0].region : undefined));

  const [selectedProvinceId, setSelectedProvinceId] = useState<string>(provinceId);
  const currentProvinceName = allProvinces.find((p) => p.id === selectedProvinceId)?.name ?? provinceName;

  const games = useAppStore((state) => state.games);
  const regionCutoff = useMemo(() => {
    const code = resolvedRegion === 'MN' ? 'MN' : (resolvedRegion === 'MT' ? 'MT' : 'MB');
    const fbH = code === 'MN' ? 16 : (code === 'MT' ? 17 : 18);
    return getCutoffFromGames(games, code, fbH, 10);
  }, [games, resolvedRegion]);

  const cutoffTimeStr = regionCutoff.formatted;

  const isPastCutoff = useMemo(() => {
    const now = new Date();
    const vnTimeStr = now.toLocaleTimeString('en-US', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false, hour: '2-digit', minute: '2-digit' });
    const [h, m] = vnTimeStr.split(':').map(Number);
    const currentMinutes = h * 60 + m;

    const vnDay = String(now.getDate()).padStart(2, '0');
    const vnMonth = String(now.getMonth() + 1).padStart(2, '0');
    const todaySlash = `${vnDay}/${vnMonth}`;

    const isToday = drawDate && (drawDate.includes(todaySlash) || drawDate.includes('Hôm nay'));
    if (!isToday) return false;

    return currentMinutes >= regionCutoff.minutes;
  }, [drawDate, regionCutoff]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTickets, setSelectedTickets] = useState<Record<string, number>>({});
  const [qtyModalTicket, setQtyModalTicket] = useState<any>(null);
  const [tempQty, setTempQty] = useState(1);

  const [apiTickets, setApiTickets] = useState<PaperTicket[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const isFirstRender = React.useRef(true);

  const fetchTickets = async (pageNum = 1, isRefresh = false, searchOverride?: string) => {
    try {
      if (isRefresh) {
        setRefreshing(true);
      } else if (pageNum === 1) {
        setLoadingTickets(true);
      } else {
        setLoadingMore(true);
      }

      const activeSearch = searchOverride !== undefined ? searchOverride : searchQuery;

      const res = await api.get('/tickets', {
        params: {
          provinceId: selectedProvinceId,
          drawDate: drawDate,
          page: pageNum,
          limit: 10,
          search: activeSearch.trim() || undefined,
        }
      });

      const raw = Array.isArray(res.data) ? res.data : (res.data?.data || []);
      // Client-side fallback if server returned unpaginated list
      let pageItems = raw;
      if (raw.length > 10) {
        let filtered = raw;
        if (activeSearch.trim()) {
          filtered = raw.filter((t: any) => t.number && t.number.includes(activeSearch.trim()));
        }
        const start = (pageNum - 1) * 10;
        pageItems = filtered.slice(start, start + 10);
      }

      const mapped = pageItems.map((t: any) => ({
        ...t,
        id: t._id,
        sold: t.isSold,
      }));

      if (pageNum === 1) {
        setApiTickets(mapped);
      } else {
        setApiTickets((prev) => [...prev, ...mapped]);
      }
      setHasMore(pageItems.length === 10);
      setPage(pageNum);
    } catch (error) {
      console.error('Lỗi lấy vé:', error);
    } finally {
      setLoadingTickets(false);
      setRefreshing(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    setPage(1);
    fetchTickets(1);
  }, [selectedProvinceId, drawDate]);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const timer = setTimeout(() => {
      setPage(1);
      fetchTickets(1, false, searchQuery);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const onRefresh = () => {
    fetchTickets(1, true);
  };

  const handleLoadMore = () => {
    if (!loadingTickets && !loadingMore && !refreshing && hasMore) {
      fetchTickets(page + 1);
    }
  };

  const tickets = apiTickets;

  const normalTickets = useMemo(() => {
    let list = tickets.filter((t) => !t.number.toLowerCase().startsWith('x'));
    list = list.filter(t => !t.sold);
    if (searchQuery.trim()) {
      list = list.filter((t) => t.number.includes(searchQuery.trim()));
    }
    return list;
  }, [tickets, searchQuery]);

  const specialTickets = useMemo(() => {
    let list = tickets.filter((t) => t.number.toLowerCase().startsWith('x'));
    list = list.filter(t => !t.sold);
    if (searchQuery.trim()) {
      list = list.filter((t) => t.number.includes(searchQuery.trim()));
    }
    return list;
  }, [tickets, searchQuery]);

  const handleToggleSelect = (ticket: PaperTicket) => {
    if (ticket.sold) return;
    const isSpecial = ticket.number.toLowerCase().startsWith('x');
    const maxQty = isSpecial ? 1 : (ticket.multiplier && Number(ticket.multiplier) > 1 ? Number(ticket.multiplier) : 1);
    if (selectedTickets[ticket.id]) {
      if (maxQty > 1) {
        setTempQty(selectedTickets[ticket.id]);
        setQtyModalTicket(ticket);
      } else {
        const newSel = { ...selectedTickets };
        delete newSel[ticket.id];
        setSelectedTickets(newSel);
      }
    } else {
      if (maxQty > 1) {
        setTempQty(1);
        setQtyModalTicket(ticket);
      } else {
        setSelectedTickets({ ...selectedTickets, [ticket.id]: 1 });
      }
    }
  };

  const handleReset = () => {
    setSelectedTickets({});
    setSearchQuery('');
  };

  const handleBuy = () => {
    if (isPastCutoff) {
      Alert.alert('Hết giờ bán vé', `Đài ${currentProvinceName} đã quá thời gian chốt vé hôm nay (Đóng lúc ${cutoffTimeStr}).`);
      return;
    }
    if (Object.keys(selectedTickets).length === 0) {
      Alert.alert('Chưa chọn vé', 'Vui lòng chọn ít nhất 1 vé để đặt mua.');
      return;
    }
    const boards: any[] = [];
    let boardIndex = 0;
    Object.entries(selectedTickets).forEach(([id, qty]) => {
      const ticket = tickets.find((t) => t.id === id);
      if (ticket) {
        const isSpecial = ticket.number.toLowerCase().startsWith('x');
        const price = isSpecial ? 1600000 : (ticket.price || 10000);
        for (let i = 0; i < qty; i++) {
          boards.push({
            id: String.fromCharCode(65 + boardIndex),
            isTC: false,
            numbers: [ticket.number],
            cost: price,
            baseCost: price
          });
          boardIndex++;
        }
      }
    });

    const totalCost = boards.reduce((sum, b) => sum + b.cost, 0);

    navigation.navigate('GamePayment', {
      gameId: `kienthiet_${selectedProvinceId}`,
      gameName: `Kiến Thiết ${currentProvinceName}`,
      playType: 'Vé Kiến Thiết',
      boards,
      totalCost,
      provinceName: currentProvinceName,
      drawDate
    });

    setSelectedTickets({});
  };

  const ticketFee = Object.entries(selectedTickets).reduce((sum, [id, qty]) => {
    const t = tickets.find((tk) => tk.id === id);
    if (!t) return sum;
    const price = t.number.toLowerCase().startsWith('x') ? 1600000 : (t.price || 10000);
    return sum + price * qty;
  }, 0);
  const serviceFee = 0;
  const totalFee = ticketFee + serviceFee;

  // Current selected date string for display
  const currentDay = new Date();
  const dayStr = `${String(currentDay.getDate()).padStart(2, '0')}/${String(currentDay.getMonth() + 1).padStart(2, '0')}/${currentDay.getFullYear()}`;
  const displayDate = drawDate || dayStr;

  // Render a grid row of 3 normal tickets
  const renderNormalGrid = () => {
    const rows: PaperTicket[][] = [];
    for (let i = 0; i < normalTickets.length; i += 3) {
      rows.push(normalTickets.slice(i, i + 3));
    }
    return (
      <View style={styles.normalGrid}>
        {rows.map((row, ri) => (
          <View key={ri} style={styles.normalGridRow}>
            {row.map((ticket) => (
              <NormalTicketCard
                key={ticket.id}
                ticket={ticket}
                isSelected={!!selectedTickets[ticket.id]}
                onPress={() => handleToggleSelect(ticket)}
              />
            ))}
            {/* Fill empty spaces if row has < 3 items */}
            {row.length < 3 &&
              Array.from({ length: 3 - row.length }).map((_, i) => (
                <View key={`empty_${i}`} style={styles.normalCardPlaceholder} />
              ))}
          </View>
        ))}
      </View>
    );
  };

  const renderSpecialGrid = () => {
    const rows: PaperTicket[][] = [];
    for (let i = 0; i < specialTickets.length; i += 3) {
      rows.push(specialTickets.slice(i, i + 3));
    }
    return (
      <View style={styles.specialGrid}>
        {rows.map((row, ri) => (
          <View key={ri} style={styles.specialGridRow}>
            {row.map((ticket) => (
              <SpecialTicketCard
                key={ticket.id}
                ticket={ticket}
                isSelected={!!selectedTickets[ticket.id]}
                onPress={() => handleToggleSelect(ticket)}
              />
            ))}
            {row.length < 3 &&
              Array.from({ length: 3 - row.length }).map((_, i) => (
                <View key={`empty_${i}`} style={styles.specialCardPlaceholder} />
              ))}
          </View>
        ))}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {/* ── HEADER ── */}
      <View style={[styles.header, { paddingTop: insets.top + 14 }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <ArrowLeft size={22} color="#0F2942" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{regionLabel}</Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: 160 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={400}
        onScroll={({ nativeEvent }) => {
          const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
          const isCloseToBottom = layoutMeasurement.height + contentOffset.y >= contentSize.height - 150;
          if (isCloseToBottom && !loadingTickets && !loadingMore && !refreshing && hasMore) {
            handleLoadMore();
          }
        }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#E51F27']} />
        }
      >
        {/* ── SEARCH BAR ── */}
        <View style={styles.searchBar}>
          <Search size={16} color="#8F9BB3" style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Tìm số vé..."
            placeholderTextColor="#8F9BB3"
            value={searchQuery}
            onChangeText={setSearchQuery}
            keyboardType="number-pad"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Text style={{ color: '#E51F27', fontWeight: '600', fontSize: 13 }}>Xóa</Text>
            </TouchableOpacity>
          )}
        </View>

        {isPastCutoff && (
          <View style={styles.cutoffWarningBanner}>
            <Clock size={16} color="#B91C1C" style={{ marginRight: 6 }} />
            <Text style={styles.cutoffWarningText}>
              Đã hết giờ mở bán vé đài này hôm nay (Chốt lúc {cutoffTimeStr}).
            </Text>
          </View>
        )}

        {/* ── PROVINCE FILTER TABS ── */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.provinceTabs}
        >
          {allProvinces.map((prov) => {
            const isActive = prov.id === selectedProvinceId;
            return (
              <TouchableOpacity
                key={prov.id}
                onPress={() => {
                  setSelectedProvinceId(prov.id);
                  setSelectedTickets({});
                }}
                style={[styles.provinceTabBtn, isActive && styles.provinceTabBtnActive]}
              >
                <Text style={[styles.provinceTabText, isActive && styles.provinceTabTextActive]}>
                  {prov.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* ── DATE LABEL ── */}
        <Text style={styles.dateLabel}>{displayDate}</Text>

        {/* ── NORMAL TICKETS GRID ── */}
        {normalTickets.length > 0 && renderNormalGrid()}

        {/* ── SPECIAL TICKETS GRID ── */}
        {specialTickets.length > 0 && (
          <View style={{ marginTop: 12 }}>
            {renderSpecialGrid()}
          </View>
        )}

        {normalTickets.length === 0 && specialTickets.length === 0 && !loadingTickets && (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>Không tìm thấy vé phù hợp.</Text>
          </View>
        )}

        {loadingTickets && (
          <View style={styles.empty}>
            <ActivityIndicator size="small" color="#E51F27" style={{ marginBottom: 8 }} />
            <Text style={styles.emptyText}>Đang tải vé...</Text>
          </View>
        )}

        {loadingMore && (
          <View style={{ paddingVertical: 14, alignItems: 'center' }}>
            <ActivityIndicator size="small" color="#E51F27" />
            <Text style={{ fontSize: 12, color: '#666', marginTop: 4 }}>Đang tải thêm vé...</Text>
          </View>
        )}

        {!loadingMore && hasMore && (normalTickets.length > 0 || specialTickets.length > 0) && (
          <TouchableOpacity
            style={{ padding: 12, alignItems: 'center', marginVertical: 10, backgroundColor: '#FFF', borderRadius: 8, borderWidth: 1, borderColor: '#E2E8F0' }}
            onPress={handleLoadMore}
          >
            <Text style={{ color: '#0084FA', fontWeight: 'bold' }}>Tải thêm vé (Trang {page + 1})</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      {/* ── STICKY FOOTER ── */}
      <View style={[styles.footer, { paddingBottom: 16 + insets.bottom }]}>
        <View style={styles.footerRow}>
          <Text style={styles.footerLabel}>Tiền vé:</Text>
          <Text style={styles.footerVal}>{ticketFee.toLocaleString('vi-VN')} VNĐ</Text>
        </View>
        <View style={styles.footerRow}>
          <Text style={styles.footerLabel}>Phí dịch vụ:</Text>
          <Text style={styles.footerVal}>{serviceFee.toLocaleString('vi-VN')} VNĐ</Text>
        </View>
        <View style={[styles.footerRow, { marginTop: 4 }]}>
          <Text style={styles.footerTotalLabel}>Tổng tiền:</Text>
          <Text style={[styles.footerTotalVal, { color: totalFee > 0 ? '#E51F27' : '#E51F27' }]}>
            {totalFee > 0 ? totalFee.toLocaleString('vi-VN') : '0'} VNĐ
          </Text>
        </View>

        <View style={[styles.footerBtns, { flexDirection: "row", gap: 10 }]}>
          <TouchableOpacity 
            style={[styles.buyBtn, { flex: 1, backgroundColor: COLORS.secondary }, isPastCutoff && { opacity: 0.5 }]} 
            disabled={isPastCutoff}
            onPress={() => {
              if (isPastCutoff) {
                Alert.alert('Hết giờ bán vé', `Đài ${currentProvinceName} đã quá thời gian chốt vé hôm nay (Đóng lúc ${cutoffTimeStr}).`);
                return;
              }
              if (Object.keys(selectedTickets).length === 0) {
                Alert.alert("Chưa chọn vé", "Vui lòng chọn ít nhất 1 vé để đặt mua.");
                return;
              }
              Object.entries(selectedTickets).forEach(([id, qty]) => {
                const ticket = tickets.find((t) => t.id === id);
                if (ticket) {
                  addToCart({
                    gameId: `kienthiet_${selectedProvinceId}`,
                    gameName: `XỔ SỐ KIẾN THIẾT - ${regionLabel}`,
                    numbers: [ticket.number],
                    cost: ticket.price || 10000,
                    baseCost: ticket.price || 10000,
                    quantity: qty,
                    provinceName: currentProvinceName,
                    provinceId: selectedProvinceId,
                    drawDate: drawDate,
                  });
                }
              });
              Toast.show({ type: 'success', text1: 'Thành công', text2: 'Đã thêm vào giỏ hàng' });
              setSelectedTickets({});
            }}
          >
            <Text style={styles.buyBtnText}>Thêm vào giỏ</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.buyBtn, { flex: 1 }, isPastCutoff && { opacity: 0.5 }]} 
            disabled={isPastCutoff}
            onPress={handleBuy}
          >
            <Text style={styles.buyBtnText}>{isPastCutoff ? 'Hết giờ chốt' : 'Mua ngay'}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <Modal visible={!!qtyModalTicket} transparent animationType="fade">
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' }}>
          <View style={{ backgroundColor: '#FFF', padding: 20, borderRadius: 12, width: '80%', alignItems: 'center' }}>
            <Text style={{ fontSize: 18, fontWeight: 'bold', marginBottom: 10, color: '#0F2942' }}>Chọn số lượng vé</Text>
            <Text style={{ fontSize: 16, marginBottom: 10 }}>Vé số: <Text style={{ color: '#E51F27', fontWeight: 'bold' }}>{qtyModalTicket?.number}</Text></Text>
            {qtyModalTicket?.imageUrl ? (
              <Image
                source={{ uri: qtyModalTicket.imageUrl }}
                style={{ width: '100%', height: 120, resizeMode: 'contain', marginBottom: 20, borderRadius: 8 }}
              />
            ) : null}

            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 20 }}>
              <TouchableOpacity
                style={{ width: 40, height: 40, backgroundColor: '#F0F0F0', borderRadius: 8, justifyContent: 'center', alignItems: 'center' }}
                onPress={() => setTempQty(Math.max(1, tempQty - 1))}
              >
                <Text style={{ fontSize: 24, fontWeight: 'bold' }}>-</Text>
              </TouchableOpacity>

              <Text style={{ fontSize: 20, fontWeight: 'bold', marginHorizontal: 20 }}>{tempQty}</Text>

              <TouchableOpacity
                style={{ width: 40, height: 40, backgroundColor: '#F0F0F0', borderRadius: 8, justifyContent: 'center', alignItems: 'center' }}
                onPress={() => setTempQty(Math.min(qtyModalTicket?.multiplier || 1, tempQty + 1))}
              >
                <Text style={{ fontSize: 24, fontWeight: 'bold' }}>+</Text>
              </TouchableOpacity>
            </View>

            <Text style={{ color: '#888', marginBottom: 20 }}>Số vé hiện có: {qtyModalTicket?.multiplier}</Text>

            <View style={{ flexDirection: 'row', justifyContent: 'space-between', width: '100%' }}>
              <TouchableOpacity
                style={{ flex: 1, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#DDD', marginRight: 10, alignItems: 'center' }}
                onPress={() => {
                  if (qtyModalTicket && selectedTickets[qtyModalTicket.id]) {
                    const newSel = { ...selectedTickets };
                    delete newSel[qtyModalTicket.id];
                    setSelectedTickets(newSel);
                  }
                  setQtyModalTicket(null);
                }}
              >
                <Text style={{ fontWeight: '600', color: '#666' }}>Bỏ chọn vé</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={{ flex: 1, padding: 12, borderRadius: 8, backgroundColor: '#E51F27', alignItems: 'center' }}
                onPress={() => {
                  if (qtyModalTicket) {
                    setSelectedTickets({ ...selectedTickets, [qtyModalTicket.id]: tempQty });
                  }
                  setQtyModalTicket(null);
                }}
              >
                <Text style={{ fontWeight: '600', color: '#FFF' }}>Xác nhận</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

    </View>
  );
}

// ============================================================
// Styles
// ============================================================
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F4F6F9',
  },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EBF0F3',
  },
  backBtn: {
    width: 38,
    height: 38,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F2942',
    letterSpacing: 0.5,
    textAlign: 'center',
    flex: 1,
  },

  // Scroll
  scrollContent: {
    paddingHorizontal: 12,
    paddingTop: 14,
  },

  // Search
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#EBF0F3',
    marginBottom: 12,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 1,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: '#0F2942',
    padding: 0,
    height: '100%',
  },
  cutoffWarningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEE2E2',
    borderColor: '#FECDD3',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 12,
  },
  cutoffWarningText: {
    fontSize: 12,
    color: '#B91C1C',
    fontWeight: '600',
    flex: 1,
  },

  // Province tabs
  provinceTabs: {
    flexDirection: 'row',
    paddingBottom: 12,
    gap: 8,
  },
  provinceTabBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#EBF0F3',
  },
  provinceTabBtnActive: {
    backgroundColor: '#E51F27',
    borderColor: '#E51F27',
  },
  provinceTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#8F9BB3',
  },
  provinceTabTextActive: {
    color: '#FFFFFF',
  },

  // Date label
  dateLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#E51F27',
    marginBottom: 10,
  },

  // Normal ticket grid
  normalGrid: {
    gap: 8,
  },
  normalGridRow: {
    flexDirection: 'row',
    gap: 8,
  },
  normalCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#E51F27',
    paddingVertical: 9,
    paddingHorizontal: 8,
    position: 'relative',
    minHeight: 44,
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 3,
    elevation: 1,
  },
  normalCardSelected: {
    backgroundColor: '#FFF0F0',
    borderColor: '#B30000',
    borderWidth: 2,
  },
  normalCardInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  normalCardNumber: {
    fontSize: 13,
    fontWeight: '700',
    color: '#E51F27',
    flexShrink: 1,
  },
  normalCardNumberSelected: {
    color: '#B30000',
  },
  normalCardMultiplier: {
    position: 'absolute',
    top: -6,
    right: -4,
    fontSize: 9,
    fontWeight: '700',
    color: '#8F9BB3',
    backgroundColor: '#F4F6F9',
    paddingHorizontal: 2,
    borderRadius: 4,
  },
  normalCardPlaceholder: {
    flex: 1,
  },

  // Special ticket grid
  specialGrid: {
    gap: 8,
  },
  specialGridRow: {
    flexDirection: 'row',
    gap: 8,
  },
  specialCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#EBF0F3',
    paddingVertical: 9,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    position: 'relative',
    minHeight: 44,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 3,
    elevation: 1,
  },
  specialCardSelected: {
    backgroundColor: '#FFF8F0',
    borderColor: '#FF6B00',
    borderWidth: 2,
  },
  specialCardNumber: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F2942',
    flexShrink: 1,
  },
  specialCardNumberSelected: {
    color: '#FF6B00',
  },
  specialCardMultiplier: {
    position: 'absolute',
    top: -6,
    right: -4,
    fontSize: 9,
    fontWeight: '700',
    color: '#8F9BB3',
    backgroundColor: '#F4F6F9',
    paddingHorizontal: 2,
    borderRadius: 4,
  },
  specialCardPlaceholder: {
    flex: 1,
  },

  // Empty
  empty: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
    color: '#8F9BB3',
    fontStyle: 'italic',
  },

  // Footer
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#EBF0F3',
    paddingTop: 12,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowOffset: { width: 0, height: -3 },
    shadowRadius: 8,
    elevation: 12,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  footerLabel: {
    fontSize: 13,
    color: '#8F9BB3',
  },
  footerVal: {
    fontSize: 13,
    color: '#8F9BB3',
    fontWeight: '600',
  },
  footerTotalLabel: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F2942',
  },
  footerTotalVal: {
    fontSize: 15,
    fontWeight: '800',
  },
  footerBtns: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 10,
  },
  resetBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: '#FFE5E5',
    alignItems: 'center',
  },
  resetBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#E51F27',
  },
  buyBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: '#0B3A60',
    alignItems: 'center',
  },
  buyBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
