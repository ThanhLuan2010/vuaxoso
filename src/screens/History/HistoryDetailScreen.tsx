
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  StatusBar,
  Image,
  ActivityIndicator,
  Modal,
  FlatList,
  RefreshControl,
} from 'react-native';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, Trophy, X, Award } from 'lucide-react-native';
import { COLORS, TYPOGRAPHY, SPACING, SHADOWS, BORDER_RADIUS } from '../../theme/theme';
import api from '../../services/api';
import { useOrderDetailQuery } from '../../hooks/queries';

const parseWinningNumbers = (raw: any): string[] => {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === 'string') {
    return raw.split(/[,;\s]+/).map(s => s.trim()).filter(Boolean);
  }
  return [];
};

const isPermDigits = (s1: string, s2: string): boolean =>
  s1.split('').sort().join('') === s2.split('').sort().join('');

const getThanTai4HitFlags = (nums: any[], wNumbers: any[]): boolean[] | null => {
  const cleanWin = (wNumbers || []).map(x => String(x ?? '').trim()).filter(x => x !== '');
  const cleanNums = (nums || []).map(x => String(x ?? '').trim()).filter(x => x !== '');
  const joinedWin = cleanWin.join('').replace(/\D/g, '');
  const winStr = joinedWin.length === 4
    ? joinedWin
    : (cleanWin.length === 1 && joinedWin.length > 0 && joinedWin.length < 4 ? joinedWin.padStart(4, '0') : joinedWin);
  const ticketStr = cleanNums.join('').replace(/\D/g, '');
  if (winStr.length !== 4 || ticketStr.length !== 4) return null;

  const [A, , , D] = ticketStr;
  const [W, , , Z] = winStr;
  const first3Ticket = ticketStr.slice(0, 3);
  const first3Win = winStr.slice(0, 3);
  const last3Ticket = ticketStr.slice(1, 4);
  const last3Win = winStr.slice(1, 4);

  let flags: [boolean, boolean, boolean, boolean] = [false, false, false, false];
  if (ticketStr === winStr || isPermDigits(ticketStr, winStr)) {
    flags = [true, true, true, true];
  } else if (last3Ticket === last3Win) {
    flags = [false, true, true, true];
  } else if (first3Ticket === first3Win) {
    flags = [true, true, true, false];
  } else if (isPermDigits(last3Ticket, last3Win)) {
    flags = [false, true, true, true];
  } else if (isPermDigits(first3Ticket, first3Win)) {
    flags = [true, true, true, false];
  } else if (ticketStr.slice(2, 4) === winStr.slice(2, 4)) {
    flags = [false, false, true, true];
  } else if (ticketStr.slice(0, 2) === winStr.slice(0, 2)) {
    flags = [true, true, false, false];
  } else if (D === Z) {
    flags = [false, false, false, true];
  } else if (A === W) {
    flags = [true, false, false, false];
  }

  if (cleanNums.length === 4) {
    return flags;
  }
  if (cleanNums.length === 1) {
    return [flags.some(Boolean)];
  }
  return null;
};

const parseDt123Groups = (arr: any[]): [string, string, string] | null => {
  const clean = (arr || []).map(x => String(x ?? '').trim()).filter(x => x !== '');
  if (clean.length === 0) return null;
  if (clean.length === 3 && clean[0].length <= 1 && clean[1].length <= 2 && clean[2].length <= 3) {
    return [clean[0].slice(-1), clean[1].padStart(2, '0'), clean[2].padStart(3, '0')];
  }
  const joined = clean.join('').replace(/\D/g, '');
  if (joined.length === 6) {
    return [joined[0], joined.slice(1, 3), joined.slice(3, 6)];
  }
  if (clean.length >= 3) {
    return [clean[0].slice(-1), clean[1].padStart(2, '0').slice(-2), clean[2].padStart(3, '0').slice(-3)];
  }
  return null;
};

const getDt123HitFlags = (nums: any[], wNumbers: any[]): boolean[] | null => {
  const winGroups = parseDt123Groups(wNumbers);
  const ticketGroups = parseDt123Groups(nums);
  if (!winGroups || !ticketGroups) return null;

  const [tB1, tB2, tB3] = ticketGroups;
  const [wB1, wB2, wB3] = winGroups;

  const hit1 = tB1 === wB1;

  let hit2: [boolean, boolean] = [false, false];
  if (tB2 === wB2) hit2 = [true, true];
  else if (tB2[1] === wB2[1]) hit2 = [false, true];

  let hit3: [boolean, boolean, boolean] = [false, false, false];
  if (tB3 === wB3 || isPermDigits(tB3, wB3)) hit3 = [true, true, true];
  else if (tB3.slice(1) === wB3.slice(1)) hit3 = [false, true, true];
  else if (tB3[2] === wB3[2]) hit3 = [false, false, true];

  return [hit1, hit2[0], hit2[1], hit3[0], hit3[1], hit3[2]];
};

export default function HistoryDetailScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const route = useRoute();
  const { ticket: initialTicket, orderId } = (route.params as any) || {};

  const [ticket, setTicket] = useState<any>(initialTicket);
  const [loading, setLoading] = useState(!initialTicket);
  const [refreshing, setRefreshing] = useState(false);
  const [imageViewerVisible, setImageViewerVisible] = useState(false);
  const [selectedNumbers, setSelectedNumbers] = useState<string[]>([]);
  const [selectedNumbersItem, setSelectedNumbersItem] = useState<any>(null);
  const [allNumbersModalVisible, setAllNumbersModalVisible] = useState(false);
  const [allItemsModalVisible, setAllItemsModalVisible] = useState(false);
  const [drawInfo, setDrawInfo] = useState<any>(null);

  const fetchOrderDetail = useCallback(async (isRefresh = false) => {
    const rawId = orderId || ticket?._id || ticket?.id || ticket?.orderId;
    if (!rawId) return;
    const cleanId = String(rawId).replace(/^#/, '').trim();
    if (!cleanId) return;
    const idToFetch = encodeURIComponent(cleanId);
    try {
      if (isRefresh) setRefreshing(true);
      let orderData: any = null;

      // 1. Thử gọi API lấy chi tiết đơn hàng trực tiếp
      try {
        const res = await api.get(`/orders/${idToFetch}`);
        const data = res.data?.data || res.data;
        if (data && typeof data === 'object' && (data._id || data.orderId)) {
          orderData = data;
        }
      } catch (directErr) {
        console.log('Direct fetch /orders/' + idToFetch + ' failed, attempting fallback to /orders/my-orders:', directErr);
      }

      // 2. Cơ chế cứu hộ (Fallback): Nếu gọi trực tiếp không ra, tìm trong danh sách vé người dùng
      if (!orderData) {
        try {
          const myOrdersRes = await api.get('/orders/my-orders', { params: { limit: 50 } });
          const myOrders = Array.isArray(myOrdersRes.data?.data)
            ? myOrdersRes.data.data
            : (Array.isArray(myOrdersRes.data) ? myOrdersRes.data : []);

          const lowerCleanId = cleanId.toLowerCase();
          const matched = myOrders.find((o: any) => {
            const oId = String(o._id || '').toLowerCase();
            const ordCode = String(o.orderId || '').replace(/^#/, '').toLowerCase();
            return (
              oId === lowerCleanId ||
              ordCode === lowerCleanId ||
              oId.includes(lowerCleanId) ||
              ordCode.includes(lowerCleanId) ||
              lowerCleanId.includes(ordCode)
            );
          });

          if (matched) {
            orderData = matched;
          }
        } catch (fallbackErr) {
          console.log('Fallback to /orders/my-orders error:', fallbackErr);
        }
      }

      if (orderData) {
        setTicket(orderData);
      }
    } catch (err) {
      console.log('fetchOrderDetail error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [orderId, ticket?._id, ticket?.id, ticket?.orderId]);

  useEffect(() => {
    if (orderId && (!ticket || (ticket.orderId !== orderId && ticket._id !== orderId))) {
      fetchOrderDetail();
    }
  }, [orderId, fetchOrderDetail]);

  // Đồng bộ kết quả chi tiết của kỳ quay từ backend nếu cần
  useEffect(() => {
    const fetchDrawResult = async () => {
      try {
        const isSettled = ticket?.isWinner === true || (ticket?.prizeAmount != null && Number(ticket?.prizeAmount) > 0) || ticket?.status === 'completed';

        // Nếu vé chưa có kết quả (đang chờ kết quả/chờ in), tuyệt đối không query hay gán kết quả xổ số
        if (!isSettled) {
          if (ticket?.draw && ticket.draw.status === 'open') {
            setDrawInfo(ticket.draw);
          } else {
            setDrawInfo(null);
          }
          return;
        }

        // 1. Ưu tiên sử dụng draw đã được đính kèm từ backend (qua getOrderById)
        if (ticket?.draw) {
          setDrawInfo(ticket.draw);
          if (!isSettled && (ticket.draw.status === 'open' || (ticket.draw.closeTime && new Date(ticket.draw.closeTime).getTime() > Date.now()))) {
            return; // Kỳ quay đang mở hoặc ở tương lai -> dừng ngay, không query kết quả cũ!
          }
        }

        // 2. Nếu vé chưa xử lý và có ngày quay ở tương lai, không gọi API kết quả
        if (!isSettled && ticket?.drawDate) {
          const parts = ticket.drawDate.split('/');
          if (parts.length === 3) {
            const drawDayStart = new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]), 0, 0, 0);
            if (Date.now() < drawDayStart.getTime()) {
              return;
            }
          }
        }

        let code = ticket?.gameType;
        if (code === 'xoso_3mien' && ticket?.region) {
          code = ticket.region.toUpperCase();
        }
        if (code?.includes('max_3d') || code?.includes('max3d')) {
          code = (ticket?.playType === 'Max3D Pro' || ticket?.gameType === 'max_3d_pro') ? 'max_3d_pro' : 'max_3d';
        } else if (code === 'mega' || code === 'mega645' || code?.includes('mega')) {
          code = 'mega_645';
        } else if (code === 'power' || code === 'power655' || code?.includes('power')) {
          code = 'power_655';
        } else if (code === 'max4d' || code === 'max_4d') {
          code = 'max_4d';
        }
        if (!code) return;

        const res = await api.get('/draws/results', { params: { code, limit: 50 } }).catch(() => null);
        if (res?.data && Array.isArray(res.data)) {
          const rawCode =
            ticket.drawCode ||
            ticket.draw?.drawCode ||
            (ticket.drawId && !ticket.drawId.match(/^[0-9a-f]{24}$/i) && !ticket.drawId.includes('/') ? ticket.drawId : '') ||
            (typeof ticket.drawDate === 'string' ? ticket.drawDate.match(/#(\d+)/)?.[0] : '');
          const cleanTicketDate = ticket.drawDate ? ticket.drawDate.replace(/^Kỳ\s*#*\d+\s*[-–]\s*/i, '').trim().split(/\s+/)[0] : '';
          const dayOfDate = cleanTicketDate.split(/[\/\-\s]/)[0];
          let cleanDrawCode = rawCode ? String(rawCode).replace(/^#+/, '').trim() : '';
          // Loại bỏ mã giả do bắt nhầm ngày (ví dụ #20 khi ngày là 20)
          if (cleanDrawCode && cleanDrawCode === dayOfDate && cleanDrawCode.length <= 2) {
            cleanDrawCode = '';
          }
          const cleanDrawId = (ticket.drawId || '').replace(/^#/, '').trim();
          const targetProv = (ticket.provinceName || '').toLowerCase().trim();

          const found = res.data.find((d: any) => {
            // Kiểm tra khớp ObjectId chính xác nếu có
            if (ticket.draw?._id && String(d._id) === String(ticket.draw._id)) return true;
            if (ticket.drawId && String(d._id) === String(ticket.drawId)) return true;

            const isWeeklySharedGame = ['xoso_3mien', 'lode', 'MB', 'MT', 'MN'].includes(code) || code.startsWith('kienthiet');
            const dCode = (d.drawCode || '').replace(/^#/, '').trim();

            if (isWeeklySharedGame) {
              // BẮT BUỘC KHỚP ĐÀI
              if (targetProv) {
                const dProvName = (d.province?.name || d.provinceName || d.provinceId || '').toLowerCase().trim();
                if (dProvName && !dProvName.includes(targetProv) && !targetProv.includes(dProvName)) {
                  return false; // Khác đài!
                }
              }

              // BẮT BUỘC KHỚP NGÀY
              if (ticket.drawDate) {
                const dCloseTime = d.closeTime || d.drawTime || d.date;
                if (dCloseTime && cleanTicketDate && cleanTicketDate.includes('/')) {
                  const dt = new Date(dCloseTime);
                  const dVnDate = dt.toLocaleDateString('en-GB', { timeZone: 'Asia/Ho_Chi_Minh' });
                  if (dVnDate !== cleanTicketDate) {
                    return false; // Khác ngày!
                  }
                }
              }

              // Nếu cả 2 đều có drawCode hợp lệ thì so khớp
              if (cleanDrawCode && dCode && dCode !== cleanDrawCode) {
                return false;
              }

              return true;
            }

            // Các game khác (Vietlott, Keno, Điện toán)
            const isCodeMatch = (cleanDrawCode && dCode === cleanDrawCode) || (cleanDrawId && dCode === cleanDrawId);
            return Boolean(isCodeMatch);
          });

          if (found) {
            setDrawInfo(found);
          }
        }
      } catch (e) {
        console.log('Error fetching draw result in HistoryDetail:', e);
      }
    };
    if (ticket) {
      fetchDrawResult();
    }
  }, [ticket?.gameType, ticket?.drawId, ticket?.region, ticket?.provinceName, ticket?.drawDate, ticket?.draw, ticket?.status, ticket?.isWinner, ticket?.prizeAmount]);

  const onRefresh = useCallback(() => {
    fetchOrderDetail(true);
  }, [fetchOrderDetail]);

  // TẤT CẢ CÁC HOOKS PHẢI ĐƯỢC GỌI Ở ĐẦU COMPONENT TRƯỚC CÁC LỆNH RETURN ĐIỀU KIỆN
  const isWinning = ticket?.isWinner === true || (ticket?.prizeAmount != null && Number(ticket.prizeAmount) > 0);

  const winningNumbersList = useMemo(() => {
    // Nếu vé chưa hoàn thành/chưa có kết quả, tuyệt đối không trả về kết quả
    const isSettled = ticket?.isWinner === true || (ticket?.prizeAmount != null && Number(ticket?.prizeAmount) > 0) || ticket?.status === 'completed';
    if (!isSettled) {
      return [];
    }

    // 1. Ưu tiên số trúng đã lưu trong vé hoặc draw
    const fromTicket = parseWinningNumbers(ticket?.winningNumbers);
    if (fromTicket.length > 0) return fromTicket;
    const fromDraw = parseWinningNumbers(drawInfo?.winningNumbers || ticket?.draw?.winningNumbers || ticket?.drawResult?.winningNumbers);
    if (fromDraw.length > 0) return fromDraw;

    return [];
  }, [ticket?.winningNumbers, drawInfo?.winningNumbers, drawInfo?.status, drawInfo?.closeTime, ticket?.draw, ticket?.drawResult, ticket?.drawDate, ticket?.status, isWinning]);

  const userBetNumbers = useMemo(() => {
    const set = new Set<string>();
    const gType = (ticket?.gameType || '').toLowerCase();
    const is3dGame = gType.includes('max_3d') || gType === 'max_3d' || gType === 'max_3d_pro';
    const isMax4d = gType.includes('max_4d') || gType.includes('max4d');

    const processNumbers = (nums: any[]) => {
      if (!Array.isArray(nums)) return;
      const flat = nums.flatMap((n: any) => String(n).trim().split(/[&,;\s-]+/)).filter(Boolean);

      if (is3dGame) {
        if (flat.length >= 6) {
          set.add(flat.slice(0, 3).join(''));
          set.add(flat.slice(3, 6).join(''));
        } else if (flat.length >= 3) {
          set.add(flat.slice(0, 3).join(''));
        }
      }

      if (isMax4d) {
        if (flat.length >= 4) {
          set.add(flat.slice(0, 4).join(''));
        }
      }

      const isBingo18 = gType === 'bingo18' || gType === 'bingo_18';
      if (!isBingo18) {
        const joined = flat.join('').replace(/\D/g, '');
        if (joined.length >= 2) set.add(joined);
      }
      flat.forEach((s: string) => {
        if (s) {
          set.add(s);
          if (!isBingo18) {
            set.add(s.padStart(2, '0'));
          }
        }
      });
    };

    if (Array.isArray(ticket?.items)) {
      ticket.items.forEach((it: any) => {
        processNumbers(it.numbers);
      });
    }
    if (Array.isArray(ticket?.numbers)) {
      processNumbers(ticket.numbers);
    }
    return set;
  }, [ticket?.items, ticket?.numbers, ticket?.gameType]);

  // Bộ số Xiên thực sự trúng thưởng để highlight xanh chuẩn xác trên bảng kết quả
  const winningXienNumbers = useMemo(() => {
    const set = new Set<string>();
    if (!isWinning || !winningNumbersList || winningNumbersList.length === 0) return set;
    const allLast2Set = new Set(winningNumbersList.map(n => String(n).trim().padStart(2, '0').slice(-2)));

    const checkCombos = (itemsList: any[]) => {
      itemsList.forEach((it: any) => {
        const rawNums = it.numbers || [];
        const flatStrings: string[] = [];
        rawNums.forEach((item: any) => {
          if (typeof item !== 'string') return;
          const trimmed = item.trim();
          if (!trimmed) return;
          if (trimmed.includes('&')) {
            const parts = trimmed.split(/[,;\s\n]+/).map(s => s.trim()).filter(Boolean);
            flatStrings.push(...parts);
          } else {
            flatStrings.push(trimmed);
          }
        });

        flatStrings.forEach((str: string) => {
          const parts = str.split(/[&,;\s-]+/).map(s => s.trim().padStart(2, '0')).filter(s => /^\d{2}$/.test(s));
          if (parts.length >= 2 && parts.every(n => allLast2Set.has(n))) {
            parts.forEach(n => set.add(n));
          }
        });
      });
    };

    if (Array.isArray(ticket?.items)) {
      checkCombos(ticket.items);
    } else if (Array.isArray(ticket?.numbers)) {
      checkCombos([{ numbers: ticket.numbers }]);
    }
    return set;
  }, [ticket?.items, ticket?.numbers, isWinning, winningNumbersList]);

  const isSpecialNumberMatch = useCallback((sNum: string) => {
    if (!sNum) return false;
    const cleanS = String(sNum).trim().padStart(2, '0');
    const drawSpecial = ticket?.draw?.specialNumbers?.[0] ||
      ticket?.specialNumbers?.[0] ||
      (drawInfo?.specialNumbers?.[0]) ||
      (winningNumbersList && winningNumbersList.length >= 6 ? winningNumbersList[5] : null);
    if (!drawSpecial) return false;
    return String(drawSpecial).trim().padStart(2, '0') === cleanS;
  }, [ticket?.draw, ticket?.specialNumbers, drawInfo?.specialNumbers, winningNumbersList]);

  const isMax4dDigitMatch = useCallback((item: any, digitIdx: number) => {
    if (!winningNumbersList || winningNumbersList.length === 0) return false;
    const rawNums = Array.isArray(item?.numbers)
      ? item.numbers.flatMap((n: any) => String(n).trim().split(/\s+/)).filter(Boolean)
      : [];
    const numStr = rawNums.join('').replace(/\D/g, '').padStart(4, '0');
    if (numStr.length !== 4) return false;
    const w = winningNumbersList.map((n: any) => String(n).trim().padStart(4, '0'));
    const nhat = w[0];
    const nhi = w.slice(1, 3);
    const ba = w.slice(3, 6);

    // Trúng Nhất, Nhì, Ba: tất cả 4 chữ số đều khớp
    if (numStr === nhat || nhi.includes(numStr) || ba.includes(numStr)) {
      return true;
    }
    // Trúng Khuyến khích 1 (3 chữ số cuối khớp với 3 số cuối Giải Nhất)
    if (nhat && numStr.slice(-3) === nhat.slice(-3) && digitIdx >= 1) {
      return true;
    }
    // Trúng Khuyến khích 2 (2 chữ số cuối khớp với 2 số cuối Giải Nhất)
    if (nhat && numStr.slice(-2) === nhat.slice(-2) && digitIdx >= 2) {
      return true;
    }
    return false;
  }, [winningNumbersList]);

  const isMax3dDigitMatch = useCallback((item: any, digitIdx: number) => {
    if (!winningNumbersList || winningNumbersList.length === 0) return false;
    const rawNums = Array.isArray(item?.numbers)
      ? item.numbers.flatMap((n: any) => String(n).trim().split(/\s+/)).filter(Boolean)
      : [];
    const wSet = new Set(winningNumbersList.map((n: any) => String(n).trim()));
    if (rawNums.length >= 6) {
      if (digitIdx < 3) {
        const num1 = rawNums.slice(0, 3).join('');
        return wSet.has(num1);
      } else if (digitIdx < 6) {
        const num2 = rawNums.slice(3, 6).join('');
        return wSet.has(num2);
      }
    } else if (rawNums.length >= 3) {
      const num = rawNums.slice(0, 3).join('');
      return wSet.has(num);
    } else if (rawNums.length === 2) {
      if (digitIdx === 0) return wSet.has(rawNums[0]);
      if (digitIdx === 1) return wSet.has(rawNums[1]);
    } else if (rawNums.length === 1) {
      return wSet.has(rawNums[0]);
    }
    return false;
  }, [winningNumbersList]);

  const isThanTai4DigitMatch = useCallback((item: any, digitIdx: number) => {
    if (!winningNumbersList || winningNumbersList.length === 0) return false;
    const rawNums = Array.isArray(item?.numbers)
      ? item.numbers.flatMap((n: any) => String(n).trim().split(/\s+/)).filter(Boolean)
      : [];
    const flags = getThanTai4HitFlags(rawNums, winningNumbersList);
    return Boolean(flags && digitIdx >= 0 && digitIdx < flags.length && flags[digitIdx]);
  }, [winningNumbersList]);

  const renderDt123Formatted = useCallback((nums: string[], fontSize?: number) => {
    const groups = parseDt123Groups(nums);
    const baseStyle = fontSize
      ? { fontSize, color: '#0F2942', fontWeight: '500' as const }
      : styles.ticketNumText;
    const winStyle = { color: '#E51F27', fontWeight: 'bold' as const };
    const dashStyle = [baseStyle, { color: '#94A3B8', fontWeight: '600' as const }];

    if (!groups) {
      return nums.map((n, i) => (
        <Text key={i} style={baseStyle}>{n}</Text>
      ));
    }

    const [g1, g2, g3] = groups;
    const flags = getDt123HitFlags(nums, winningNumbersList);

    return (
      <>
        <Text style={[baseStyle, flags?.[0] && winStyle]}>{g1}</Text>
        <Text style={dashStyle}>-</Text>
        <View style={{ flexDirection: 'row' }}>
          {g2.split('').map((d, di) => (
            <Text key={`g2-${di}`} style={[baseStyle, flags?.[1 + di] && winStyle]}>{d}</Text>
          ))}
        </View>
        <Text style={dashStyle}>-</Text>
        <View style={{ flexDirection: 'row' }}>
          {g3.split('').map((d, di) => (
            <Text key={`g3-${di}`} style={[baseStyle, flags?.[3 + di] && winStyle]}>{d}</Text>
          ))}
        </View>
      </>
    );
  }, [winningNumbersList]);

  const isNumberMatch = useCallback((n: string, item?: any) => {
    if (!winningNumbersList || winningNumbersList.length === 0) return false;
    const cleanN = String(n || '').trim();
    if (!cleanN) return false;

    const gType = (ticket?.gameType || '').toLowerCase();
    const pType = (item?.playType || ticket?.playType || '').toLowerCase();

    if (gType === 'than_tai_4' || gType === 'than_tai' || gType === 'dientoan_123' || gType === 'dientoan123') {
      return false;
    }

    // Với Lotto 5/35 & 5/70: chỉ so khớp với 5 số chính (slice 0..5)
    if (gType === 'lotto_535' || gType === 'lotto_570') {
      const mains = winningNumbersList.slice(0, 5).map((w: any) => String(w).trim().padStart(2, '0'));
      return mains.includes(cleanN.padStart(2, '0'));
    }
    // Với Power 6/55 & Mega 6/45:
    if (gType.includes('power') || gType.includes('655')) {
      const mains = winningNumbersList.slice(0, 6).map((w: any) => String(w).trim().padStart(2, '0'));
      const cleanPad = cleanN.padStart(2, '0');
      if (mains.includes(cleanPad)) return true;
      const sp = ticket?.draw?.specialNumbers?.[0] || ticket?.specialNumbers?.[0] || drawInfo?.specialNumbers?.[0] || (winningNumbersList.length >= 7 ? winningNumbersList[6] : null);
      if (sp && String(sp).trim().padStart(2, '0') === cleanPad) {
        return true;
      }
      return false;
    }
    if (gType.includes('mega') || gType.includes('645')) {
      const mains = winningNumbersList.slice(0, 6).map((w: any) => String(w).trim().padStart(2, '0'));
      return mains.includes(cleanN.padStart(2, '0'));
    }

    if (gType === 'loto_235') {
      const wClean = winningNumbersList.map((w: any) => String(w || '').trim());
      if (pType.includes('bao 2')) {
        const target2 = cleanN.padStart(2, '0').slice(-2);
        return wClean.some((w: string) => w.padStart(2, '0').slice(-2) === target2);
      }
      if (pType.includes('5 số') || pType.includes('5 so') || cleanN.length === 5) {
        const target5 = cleanN.padStart(5, '0').slice(-5);
        for (let i = 0; i <= 9 && i < wClean.length; i++) {
          if (wClean[i] && wClean[i].padStart(5, '0').slice(-5) === target5) return true;
        }
        const target4 = target5.slice(-4);
        for (let i = 10; i <= 19 && i < wClean.length; i++) {
          if (wClean[i] && wClean[i].padStart(4, '0').slice(-4) === target4) return true;
        }
        const target3 = target5.slice(-3);
        for (let i = 20; i <= 22 && i < wClean.length; i++) {
          if (wClean[i] && wClean[i].padStart(3, '0').slice(-3) === target3) return true;
        }
        const target2 = target5.slice(-2);
        for (let i = 23; i <= 26 && i < wClean.length; i++) {
          if (wClean[i] && wClean[i].padStart(2, '0').slice(-2) === target2) return true;
        }
        return false;
      }
      const d = (pType.includes('4 số') || pType.includes('4 so') || cleanN.length === 4) ? 4
        : (pType.includes('3 số') || pType.includes('3 so') || cleanN.length === 3) ? 3
        : 2;
      const target = cleanN.padStart(d, '0').slice(-d);
      const matchHeadOrTail = (s: string) => s.length >= 5 && (s.slice(-d) === target || s.slice(0, d) === target);
      return matchHeadOrTail(wClean[0] || '') || matchHeadOrTail(wClean[1] || '');
    }

    if (gType.includes('keno')) {
      const isKenoClLnLabel = (label: string): boolean => {
        const l = label.trim().toLowerCase();
        return (
          l === 'lớn' || l === 'lon' ||
          l === 'nhỏ' || l === 'nho' ||
          l === 'hòa ln' || l === 'hoà ln' || l === 'hoa ln' ||
          l === 'lớn 11-12' || l === 'lon 11-12' ||
          l === 'nhỏ 11-12' || l === 'nho 11-12' ||
          l === 'chẵn' || l === 'chan' ||
          l === 'lẻ' || l === 'le' ||
          l === 'hòa cl' || l === 'hoà cl' || l === 'hoa cl' ||
          l === 'chẵn 11-12' || l === 'chan 11-12' ||
          l === 'lẻ 11-12' || l === 'le 11-12'
        );
      };
      const matchKenoClLn = (label: string): boolean => {
        const l = label.trim().toLowerCase();
        const nums = winningNumbersList.map((w: any) => parseInt(String(w || '').trim(), 10)).filter((x: number) => !isNaN(x));
        if (nums.length === 0) return false;
        const lonCount = nums.filter((x: number) => x >= 41 && x <= 80).length;
        const nhoCount = nums.filter((x: number) => x >= 1 && x <= 40).length;
        const chanCount = nums.filter((x: number) => x % 2 === 0).length;
        const leCount = nums.filter((x: number) => x % 2 !== 0).length;
        if (l === 'lớn' || l === 'lon') return lonCount >= 13;
        if (l === 'nhỏ' || l === 'nho') return nhoCount >= 13;
        if (l === 'hòa ln' || l === 'hoà ln' || l === 'hoa ln') return lonCount === 10 && nhoCount === 10;
        if (l === 'lớn 11-12' || l === 'lon 11-12') return lonCount === 11 || lonCount === 12;
        if (l === 'nhỏ 11-12' || l === 'nho 11-12') return nhoCount === 11 || nhoCount === 12;
        if (l === 'chẵn' || l === 'chan') return chanCount >= 13;
        if (l === 'lẻ' || l === 'le') return leCount >= 13;
        if (l === 'hòa cl' || l === 'hoà cl' || l === 'hoa cl') return chanCount === 10 && leCount === 10;
        if (l === 'chẵn 11-12' || l === 'chan 11-12') return chanCount === 11 || chanCount === 12;
        if (l === 'lẻ 11-12' || l === 'le 11-12') return leCount === 11 || leCount === 12;
        return false;
      };

      if (item?.numbers && Array.isArray(item.numbers) && item.numbers.some((x: any) => isKenoClLnLabel(String(x || '')))) {
        return item.numbers.some((x: any) => matchKenoClLn(String(x || '')));
      }
      if (isKenoClLnLabel(cleanN)) {
        return matchKenoClLn(cleanN);
      }
      const pad2 = cleanN.padStart(2, '0');
      return winningNumbersList.some((w: any) => String(w).trim().padStart(2, '0') === pad2);
    }

    // 1. Khớp chính xác hoàn toàn (Keno, Vietlott 6/55, 6/45, Max 3D, v.v.)
    if (winningNumbersList.includes(cleanN)) return true;
    const pad2 = cleanN.padStart(2, '0');
    if (winningNumbersList.some((w: any) => String(w).trim().padStart(2, '0') === pad2)) return true;

    // 2. Khớp đuôi giải xổ số / điện toán (Lô tô cặp, Lô tô 235, Bao lô 2, Lô đề, XSKT)
    const isTailGame =
      ['loto_cap', 'loto_235', 'bao_loto_2', 'truot_loto', 'xoso_3mien', 'lode', 'mb', 'mt', 'mn', 'lode_3mien'].includes(gType) ||
      gType.startsWith('kienthiet');

    if (isTailGame) {
      if (cleanN.length <= 2) {
        const target2 = cleanN.padStart(2, '0');
        return winningNumbersList.some((w: any) => String(w).trim().endsWith(target2));
      }
      return winningNumbersList.some((w: any) => String(w).trim().endsWith(cleanN));
    }

    // 3. Bingo 18
    if (gType === 'bingo18' || gType === 'bingo_18') {
      const cleanBet = cleanN.replace(/^dãy\s+[a-z]:\s*/i, '').trim();
      const pType = (ticket?.playType || '').toLowerCase();
      const wDice = winningNumbersList.map((x: any) => parseInt(String(x).trim(), 10)).filter((x: number) => !isNaN(x) && x >= 1 && x <= 6);
      if (wDice.length < 3) return false;
      const wSum = wDice.reduce((a: number, b: number) => a + b, 0);

      if (pType.includes('tổng') || pType.includes('tong')) {
        return parseInt(cleanBet, 10) === wSum;
      }
      if (pType.includes('tài') || pType.includes('tai') || pType.includes('xỉu') || pType.includes('xiu') || pType.includes('hoà') || pType.includes('hoa')) {
        const betLower = cleanBet.toLowerCase();
        if (betLower.includes('tài') || betLower.includes('tai')) return wSum >= 12 && wSum <= 18;
        if (betLower.includes('xỉu') || betLower.includes('xiu')) return wSum >= 3 && wSum <= 9;
        if (betLower.includes('hoà') || betLower.includes('hoa') || betLower.includes('hòa')) return wSum === 10 || wSum === 11;
        return false;
      }
      // Cơ bản: 1 số, 2 số trùng, 3 số trùng
      const digits = cleanBet.replace(/\D/g, '');
      if (digits.length === 1) {
        const d = parseInt(digits, 10);
        return wDice.filter((x: number) => x === d).length >= 1;
      }
      if (digits.length === 2 && digits[0] === digits[1]) {
        const d = parseInt(digits[0], 10);
        return wDice.filter((x: number) => x === d).length >= 2;
      }
      if (digits.length === 3 && digits[0] === digits[1] && digits[1] === digits[2]) {
        const d = parseInt(digits[0], 10);
        return wDice.filter((x: number) => x === d).length === 3;
      }
      return false;
    }

    return false;
  }, [winningNumbersList, ticket?.gameType, ticket?.playType]);

  const checkItemIsWinning = useCallback((item: any, idx: number) => {
    // 1. Nếu backend đã lưu cờ trúng thưởng riêng cho item
    if (item?.isWinner === true || (item?.prize != null && Number(item.prize) > 0)) {
      return true;
    }

    // Nếu toàn bộ vé không trúng, thì từng dãy cũng không trúng
    if (!isWinning) {
      return false;
    }

    // Nếu vé chỉ có 1 dãy cược và vé trúng -> dãy đó trúng
    if (!ticket?.items || ticket.items.length <= 1) {
      return true;
    }

    const gType = (ticket?.gameType || '').toLowerCase();
    const pType = (item?.playType || ticket?.playType || '').toLowerCase();
    const rawNums: string[] = item?.numbers || [];

    const flatNums = rawNums
      .flatMap((s: any) => String(s).split(/[&,;\s-]+/))
      .map((s: string) => s.trim())
      .filter(Boolean);

    if (flatNums.length === 0) return false;

    // --- GAME 1: LOTO CẶP (loto_cap) ---
    if (gType === 'loto_cap') {
      const w2Set = new Set(winningNumbersList.map((n: any) => String(n).trim().padStart(2, '0').slice(-2)));
      const matchedCount = flatNums.filter((n: string) => w2Set.has(n.padStart(2, '0'))).length;
      let reqCount = 2;
      if (pType.includes('4')) reqCount = 4;
      else if (pType.includes('3')) reqCount = 3;
      else reqCount = 2;
      return matchedCount >= reqCount;
    }

    // --- GAME 2: TRƯỢT LÔ TÔ (truot_loto) ---
    if (gType === 'truot_loto') {
      const w2Set = new Set(winningNumbersList.map((n: any) => String(n).trim().padStart(2, '0').slice(-2)));
      let reqCount = 4;
      if (pType.includes('10')) reqCount = 10;
      else if (pType.includes('8')) reqCount = 8;
      else reqCount = 4;
      return flatNums.length >= reqCount && flatNums.every((n: string) => !w2Set.has(n.padStart(2, '0')));
    }

    // --- GAME 3: LOTO 235 & BAO LOTO 2 ---
    if (gType === 'loto_235') {
      return flatNums.some((n: string) => isNumberMatch(n, item));
    }
    if (gType === 'bao_loto_2') {
      const w2Set = new Set(winningNumbersList.map((n: any) => String(n).trim().padStart(2, '0').slice(-2)));
      return flatNums.some((n: string) => w2Set.has(n.slice(-2)));
    }

    // --- GAME 4: LÔ ĐỀ / XỔ SỐ 3 MIỀN (MB, MT, MN, xoso_3mien, lode) ---
    if (['xoso_3mien', 'lode', 'mb', 'mt', 'mn'].includes(gType) || gType.startsWith('kienthiet')) {
      const w = winningNumbersList;
      const isMB = w.length >= 27 || gType.includes('mb') || (ticket?.region || '').toLowerCase() === 'mb';

      const special = w[0] || '';
      const specialLast2 = special.slice(-2);
      const specialFirst2 = special.slice(0, 2);
      const specialLast3 = special.slice(-3);
      const specialFirst3 = special.slice(0, 3);
      const specialLast4 = special.slice(-4);
      const specialFirst4 = special.slice(0, 4);

      const g1 = w[1] || '';
      const g1Last2 = g1.slice(-2);
      const g1First2 = g1.slice(0, 2);
      const g1Last3 = g1.slice(-3);
      const g1First3 = g1.slice(0, 3);
      const g1Last4 = g1.slice(-4);
      const g1First4 = g1.slice(0, 4);

      const allLast2Set = new Set(w.map(n => String(n || '').trim().padStart(2, '0').slice(-2)));
      const allFirst2 = w.map(n => String(n || '').trim().padStart(2, '0').slice(0, 2));
      const allLast3 = w.filter(n => n.length >= 3).map(n => String(n).trim().slice(-3));
      const allLast4 = w.filter(n => n.length >= 4).map(n => String(n).trim().slice(-4));

      let g3Pool: string[] = [];
      let g4Pool: string[] = [];
      let g5Pool: string[] = [];
      let g6Pool: string[] = [];
      let g7Pool: string[] = [];
      let g8Pool: string[] = [];

      if (isMB) {
        if (w.length >= 27) {
          g3Pool = [w[4], w[5], w[6], w[7], w[8], w[9]];
          g4Pool = [w[10], w[11], w[12], w[13]];
          g5Pool = [w[14], w[15], w[16], w[17], w[18], w[19]];
          g6Pool = [w[20], w[21], w[22]];
          g7Pool = [w[23], w[24], w[25], w[26]];
        }
      } else {
        if (w.length >= 18) {
          g3Pool = [w[3], w[4]];
          g4Pool = [w[5], w[6], w[7], w[8], w[9], w[10], w[11]];
          g5Pool = [w[12]];
          g6Pool = [w[13], w[14], w[15]];
          g7Pool = [w[16]];
          g8Pool = [w[17]];
        }
      }
      const g7Last2 = g7Pool.map(n => n.slice(-2));
      const g8 = g8Pool[0] || w[17] || w[w.length - 1] || '';
      const g8Last2 = g8.slice(-2);
      const g7 = g7Pool[0] || w[16] || '';
      const g7Last3 = g7.slice(-3);

      // 0. Lô trượt (Xiên 4, 6, 8, 10)
      if (pType.includes('trượt') || pType.includes('truot')) {
        let reqCount = 4;
        if (pType.includes('10')) reqCount = 10;
        else if (pType.includes('8')) reqCount = 8;
        else if (pType.includes('6')) reqCount = 6;
        else reqCount = 4;

        const comboStrings: string[] = [];
        rawNums.forEach((s: any) => {
          const str = String(s || '').trim();
          if (str.includes('&')) {
            comboStrings.push(...str.split(/[,;\s\n]+/).map(p => p.trim()).filter(Boolean));
          } else if (str) {
            comboStrings.push(str);
          }
        });
        const hasAmp = comboStrings.some(s => s.includes('&'));
        if (hasAmp) {
          return comboStrings.some((s: string) => {
            const parts = s.split(/[&,;\s-]+/).map(p => p.trim().padStart(2, '0')).filter(p => /^\d{2}$/.test(p));
            return parts.length >= reqCount && parts.every(p => !allLast2Set.has(p));
          });
        }
        return flatNums.length >= reqCount && flatNums.every((n: string) => !allLast2Set.has(n.padStart(2, '0')));
      }

      // 1. Xiên G1 / Xiên giải 1: Chỉ cần 1 chữ số cược nằm trong 2 số cuối giải Nhất
      if (pType.includes('xiên g1') || pType.includes('xiên giải 1') || pType.includes('xien g1') || pType.includes('xien giai 1')) {
        return flatNums.some((d: string) => g1Last2.includes(d));
      }
      // 2. Xiên ĐB: Chỉ cần 1 chữ số cược nằm trong 2 số cuối giải ĐB
      if (pType.includes('xiên đb') || pType.includes('xien db')) {
        return flatNums.some((d: string) => specialLast2.includes(d));
      }
      // 3. Xiên 3 G1 / Xiên 3 càng giải 1
      if (pType.includes('xiên 3 g1') || pType.includes('xien 3 g1') || pType.includes('xiên 3 càng giải 1') || pType.includes('xien 3 cang giai 1')) {
        return flatNums.some((d: string) => g1Last3.includes(d));
      }
      // 4. Xiên 3 ĐB / Xiên 3 càng ĐB
      if (pType.includes('xiên 3 đb') || pType.includes('xien 3 db') || pType.includes('xiên 3 càng đb') || pType.includes('xien 3 cang db')) {
        return flatNums.some((d: string) => specialLast3.includes(d));
      }
      // 5. Xiên 4 G1 / Xiên 4 càng giải 1
      if (pType.includes('xiên 4 g1') || pType.includes('xien 4 g1') || pType.includes('xiên 4 càng giải 1') || pType.includes('xien 4 cang giai 1')) {
        return flatNums.some((d: string) => g1Last4.includes(d));
      }
      // 6. Xiên 4 ĐB / Xiên 4 càng ĐB
      if (pType.includes('xiên 4 đb') || pType.includes('xien 4 db') || pType.includes('xiên 4 càng đb') || pType.includes('xien 4 cang db')) {
        return flatNums.some((d: string) => specialLast4.includes(d));
      }

      // 7. Lô xiên (Xiên 2, Xiên 3, Xiên 4): Tất cả các số trong cặp/bộ xiên phải có trong kết quả
      if (
        (pType.includes('xiên 2') || pType.includes('xien 2') || pType.includes('xiên 3') || pType.includes('xien 3') || pType.includes('xiên 4') || pType.includes('xien 4')) &&
        !pType.includes('đb') && !pType.includes('db') && !pType.includes('g1') && !pType.includes('giải 1')
      ) {
        const comboStrings: string[] = [];
        rawNums.forEach((s: any) => {
          const str = String(s || '').trim();
          if (str.includes('&')) {
            comboStrings.push(...str.split(/[,;\s\n]+/).map(p => p.trim()).filter(Boolean));
          } else if (str) {
            comboStrings.push(str);
          }
        });
        const hasAmp = comboStrings.some(s => s.includes('&'));
        if (hasAmp) {
          return comboStrings.some((s: string) => {
            const parts = s.split(/[&,;\s-]+/).map(p => p.trim().padStart(2, '0')).filter(p => /^\d{2}$/.test(p));
            return parts.length >= 2 && parts.every(p => allLast2Set.has(p));
          });
        }
        let reqCount = 2;
        if (pType.includes('3')) reqCount = 3;
        if (pType.includes('4')) reqCount = 4;
        return flatNums.length >= reqCount && flatNums.every((n: string) => allLast2Set.has(n.padStart(2, '0')));
      }

      // 8. Đề ĐB
      if (pType.includes('đề đb') || pType.includes('de db') || pType === 'đề đặc biệt') {
        return flatNums.some((n: string) => n.padStart(2, '0') === specialLast2);
      }
      // 9. Đề đầu ĐB
      if (pType.includes('đề đầu đb') || pType.includes('de dau db')) {
        return flatNums.some((n: string) => n.padStart(2, '0') === specialFirst2);
      }
      // 10. Đề G1
      if (pType.includes('đề g1') || pType.includes('de g1') || pType.includes('đề giải 1')) {
        return flatNums.some((n: string) => n.padStart(2, '0') === g1Last2);
      }
      // 11. Đề đầu G1
      if (pType.includes('đề đầu g1') || pType.includes('de dau g1') || pType.includes('đề đầu giải 1')) {
        return flatNums.some((n: string) => n.padStart(2, '0') === g1First2);
      }
      // 12. Đề giải 7 (MB)
      if (pType.includes('đề giải 7') || pType.includes('de giai 7')) {
        return flatNums.some((n: string) => g7Last2.includes(n.padStart(2, '0')));
      }
      // 13. Đề giải 8 (MN/MT)
      if (pType.includes('đề giải 8') || pType.includes('de giai 8')) {
        return flatNums.some((n: string) => n.padStart(2, '0') === g8Last2);
      }
      // 14. Đề đầu đuôi
      if (pType.includes('đề đầu đuôi') || pType.includes('de dau duoi')) {
        return flatNums.some((n: string) => n.padStart(2, '0') === specialLast2 || (isMB ? g7Last2.includes(n.padStart(2, '0')) : n.padStart(2, '0') === g8Last2));
      }
      // 15. Đề đầu / Đề đuôi
      if ((pType === 'đề đầu' || pType === 'de dau') && !pType.includes('đb') && !pType.includes('g1') && !pType.includes('giải 1')) {
        return flatNums.some((n: string) => n === special.slice(-2, -1));
      }
      if ((pType === 'đề đuôi' || pType === 'de duoi') && !pType.includes('đb') && !pType.includes('g1') && !pType.includes('giải 1')) {
        return flatNums.some((n: string) => n === special.slice(-1));
      }

      // 16. 3 Càng ĐB
      if (pType.includes('3 càng đb') || pType.includes('3 cang db') || pType === '3 càng' || pType === '3 cang') {
        return flatNums.some((n: string) => n.padStart(3, '0') === specialLast3);
      }
      // 17. 3 Càng đầu ĐB
      if (pType.includes('3 càng đầu đb') || pType.includes('3 cang dau db')) {
        return flatNums.some((n: string) => n.padStart(3, '0') === specialFirst3);
      }
      // 18. 3 Càng G1
      if (pType.includes('3 càng g1') || pType.includes('3 cang g1') || pType.includes('3 càng giải 1')) {
        return flatNums.some((n: string) => n.padStart(3, '0') === g1Last3);
      }
      // 19. 3 Càng đầu G1
      if (pType.includes('3 càng đầu g1') || pType.includes('3 cang dau g1')) {
        return flatNums.some((n: string) => n.padStart(3, '0') === g1First3);
      }
      // 20. 3 Càng giải 6 (MB)
      if (pType.includes('3 càng giải 6') || pType.includes('3 cang giai 6') || pType.includes('3 càng g6')) {
        return flatNums.some((n: string) => g6Pool.some(x => x.slice(-3) === n.padStart(3, '0')));
      }
      // 20b. 3 Càng giải 7 (MN/MT)
      if (pType.includes('3 càng giải 7') || pType.includes('3 cang giai 7') || pType.includes('3 càng g7')) {
        return flatNums.some((n: string) => g7Pool.some(x => x.slice(-3) === n.padStart(3, '0')));
      }
      // 20c. 3 Càng đầu đuôi
      if (pType.includes('3 càng đầu đuôi') || pType.includes('3 cang dau duoi')) {
        return flatNums.some((n: string) => n.padStart(3, '0') === specialLast3 || (isMB ? g6Pool.some(x => x.slice(-3) === n.padStart(3, '0')) : g7Last3 === n.padStart(3, '0')));
      }

      // 21. 4 Càng ĐB
      if (pType.includes('4 càng đb') || pType.includes('4 cang db') || pType === '4 càng' || pType === '4 cang') {
        return flatNums.some((n: string) => n.padStart(4, '0') === specialLast4);
      }
      // 22. 4 Càng đầu ĐB
      if (pType.includes('4 càng đầu đb') || pType.includes('4 cang dau db')) {
        return flatNums.some((n: string) => n.padStart(4, '0') === specialFirst4);
      }
      // 23. 4 Càng G1
      if (pType.includes('4 càng g1') || pType.includes('4 cang g1') || pType.includes('4 càng giải 1')) {
        return flatNums.some((n: string) => n.padStart(4, '0') === g1Last4);
      }
      // 23b. 4 Càng đầu G1
      if (pType.includes('4 càng đầu g1') || pType.includes('4 cang dau g1') || pType.includes('4 càng đầu giải 1')) {
        return flatNums.some((n: string) => n.padStart(4, '0') === g1First4);
      }

      // 24. Lô giải 3, 4, 5, 6
      if (pType.includes('lô giải 3') || pType.includes('lo giai 3')) {
        return flatNums.some((n: string) => g3Pool.some(x => x.slice(-2) === n.padStart(2, '0')));
      }
      if (pType.includes('lô giải 4') || pType.includes('lo giai 4')) {
        return flatNums.some((n: string) => g4Pool.some(x => x.slice(-2) === n.padStart(2, '0')));
      }
      if (pType.includes('lô giải 5') || pType.includes('lo giai 5')) {
        return flatNums.some((n: string) => g5Pool.some(x => x.slice(-2) === n.padStart(2, '0')));
      }
      if (pType.includes('lô giải 6') || pType.includes('lo giai 6')) {
        return flatNums.some((n: string) => g6Pool.some(x => x.slice(-2) === n.padStart(2, '0')));
      }

      // 25. Bao Lô
      if (pType.includes('lô 3 số') || pType.includes('lo 3 so')) {
        return flatNums.some((n: string) => allLast3.includes(n.padStart(3, '0')));
      }
      if (pType.includes('lô 4 số') || pType.includes('lo 4 so')) {
        return flatNums.some((n: string) => allLast4.includes(n.padStart(4, '0')));
      }
      if (
        pType.includes('lô 2 đầu số') || pType.includes('lo 2 dau so') ||
        pType.includes('lô 2 số đầu') || pType.includes('lo 2 so dau') ||
        pType.includes('lô đầu số') || pType.includes('lo dau so')
      ) {
        return flatNums.some((n: string) => allFirst2.includes(n.padStart(2, '0')));
      }

      // Mặc định Bao Lô 2 số
      return flatNums.some((n: string) => allLast2Set.has(n.padStart(2, '0')));
    }

    // --- GAME 5: KENO & BAO KENO & CL/LN ---
    if (gType.includes('keno')) {
      const effectivePlayType = (item?.playType || ticket?.playType || '').toLowerCase();
      const isClLn =
        gType === 'clln_keno' ||
        effectivePlayType.includes('chẵn') ||
        effectivePlayType.includes('lớn') ||
        rawNums.some((s: any) => isNaN(parseInt(String(s || '').trim(), 10)));
      if (isClLn) {
        return rawNums.some((s: any) => isNumberMatch(String(s || ''), item));
      }

      const wSet = new Set(winningNumbersList.map((n: any) => String(n).trim().padStart(2, '0')));
      const matchCount = flatNums.filter((n: string) => wSet.has(n.padStart(2, '0'))).length;

      if (gType === 'bao_keno' || effectivePlayType.includes('bao')) {
        const bacMatch = (item?.playType || ticket?.playType || '').match(/Bậc\s+(\d+)/i);
        const baoBac = bacMatch ? parseInt(bacMatch[1], 10) : (flatNums.length <= 10 ? flatNums.length : 2);
        return matchCount >= baoBac;
      }

      const bac = flatNums.length;
      if (bac === 1) return matchCount >= 1;
      if (bac === 2) return matchCount === 2;
      if (bac === 3 || bac === 4) return matchCount >= 2;
      if (bac === 5 || bac === 6) return matchCount >= 3;
      if (bac === 7) return matchCount >= 4;
      if (bac >= 8 && bac <= 10) return matchCount >= 5 || matchCount === 0;
      return matchCount >= 2;
    }

    // --- GAME: LOTTO 5/35 & LOTTO 5/70 ---
    if (gType === 'lotto_535' || gType === 'lotto_570' || gType.includes('lotto')) {
      const drawMain = new Set(winningNumbersList.slice(0, 5).map((n: any) => String(n).trim().padStart(2, '0')));
      const drawSpecial = ticket?.draw?.specialNumbers?.[0] || ticket?.specialNumbers?.[0] || (drawInfo?.specialNumbers?.[0]) || (winningNumbersList.length >= 6 ? winningNumbersList[5] : null);
      const cleanDrawSpecial = drawSpecial ? String(drawSpecial).trim().padStart(2, '0') : null;

      const itemMain = Array.from(new Set(flatNums.map((n: string) => n.padStart(2, '0'))));
      const mainMatches = itemMain.filter((n: string) => drawMain.has(n)).length;

      const itemSpecial: string[] = Array.isArray(item?.specialNumbers)
        ? Array.from(new Set<string>(item.specialNumbers.map((sn: any) => String(sn).trim().padStart(2, '0')).filter(Boolean)))
        : [];
      let hasSpecial = false;
      if (cleanDrawSpecial && itemSpecial.length > 0) {
        hasSpecial = itemSpecial.some((sn: string) => sn === cleanDrawSpecial);
      }

      // Luật trúng thưởng Lotto 5/35 & 5/70 theo bảng Excel:
      const mainLen = itemMain.length;
      if (mainLen === 5 && itemSpecial.length >= 2) {
        return mainMatches >= 4 || hasSpecial;
      }
      if (mainLen === 4) {
        return hasSpecial && mainMatches >= 1;
      }
      if (mainLen === 6 || mainLen === 7) {
        return mainMatches === 5 || (hasSpecial && mainMatches >= 1);
      }
      if (mainLen >= 8) {
        return mainMatches === 5 || hasSpecial;
      }
      if (gType === 'lotto_570') {
        return mainMatches >= 1 || hasSpecial;
      }
      return mainMatches >= 3 || hasSpecial;
    }

    // --- GAME: POWER 6/55 & MEGA 6/45 ---
    if (gType.includes('power') || gType.includes('mega') || gType.includes('655') || gType.includes('645')) {
      const main6 = new Set(winningNumbersList.slice(0, 6).map((n: any) => String(n).trim().padStart(2, '0')));
      const matchCount = flatNums.filter((n: string) => main6.has(n.padStart(2, '0'))).length;
      if (flatNums.length === 5) return matchCount >= 2; // Bao 5 trúng từ 2 số
      return matchCount >= 3;
    }

    // --- GAME: ĐIỆN TOÁN 6X36 ---
    if (gType.includes('636')) {
      const main6 = new Set(winningNumbersList.slice(0, 6).map((n: any) => String(n).trim().padStart(2, '0')));
      const matchCount = flatNums.filter((n: string) => main6.has(n.padStart(2, '0'))).length;
      if (flatNums.length === 4) return main6.size >= 2;
      if (flatNums.length === 5) return matchCount >= 1;
      return matchCount >= 2; // Trúng từ 2 số trở lên
    }

    // --- GAME: ĐIỆN TOÁN THẦN TÀI 4 ---
    if (gType === 'than_tai_4' || gType === 'than_tai') {
      const flags = getThanTai4HitFlags(item?.numbers || flatNums, winningNumbersList);
      return Boolean(flags && flags.some(Boolean));
    }

    // --- GAME: ĐIỆN TOÁN 1*2*3 ---
    if (gType === 'dientoan_123' || gType === 'dientoan123' || pType.includes('1-2-3') || pType.includes('1*2*3')) {
      const flags = getDt123HitFlags(item?.numbers || flatNums, winningNumbersList);
      return Boolean(flags && flags.some(Boolean));
    }

    // --- GAME: MAX 4D ---
    if (gType === 'max_4d' || gType.includes('max4d')) {
      const raw = Array.isArray(item?.numbers) ? item.numbers.join('') : flatNums.join('');
      const numStr = raw.replace(/\D/g, '').padStart(4, '0');
      if (numStr.length !== 4) return false;
      const w = winningNumbersList.map((n: any) => String(n).trim().padStart(4, '0'));
      if (w.length < 6) return false;
      const nhat = w[0];
      const nhi = w.slice(1, 3);
      const ba = w.slice(3, 6);
      return (
        numStr === nhat ||
        nhi.includes(numStr) ||
        ba.includes(numStr) ||
        numStr.slice(-3) === nhat.slice(-3) ||
        numStr.slice(-2) === nhat.slice(-2)
      );
    }

    // --- GAME: MAX 3D, MAX 3D+, MAX 3D PRO ---
    if (gType.includes('max_3d') || gType === 'max_3d' || gType === 'max_3d_pro') {
      const wSet = new Set(winningNumbersList.map((n: any) => String(n).trim()));
      if (flatNums.length >= 6) {
        const num1 = flatNums.slice(0, 3).join('');
        const num2 = flatNums.slice(3, 6).join('');
        return wSet.has(num1) || wSet.has(num2);
      }
      if (flatNums.length === 2 && flatNums[0].length === 3 && flatNums[1].length === 3) {
        return wSet.has(flatNums[0]) || wSet.has(flatNums[1]);
      }
      if (flatNums.length >= 3) {
        const num = flatNums.slice(0, 3).join('');
        return wSet.has(num);
      }
      if (flatNums.length === 1 && (flatNums[0].length === 3 || flatNums[0].length === 6)) {
        if (flatNums[0].length === 6) {
          return wSet.has(flatNums[0].slice(0, 3)) || wSet.has(flatNums[0].slice(3, 6));
        }
        return wSet.has(flatNums[0]);
      }
      return flatNums.some((n: string) => wSet.has(n));
    }

    // --- GAME: BINGO 18 ---
    if (gType.includes('bingo')) {
      const pType = (item?.playType || ticket?.playType || '').toLowerCase();
      const wDice = winningNumbersList.map((x: any) => parseInt(String(x).trim(), 10)).filter((x: number) => !isNaN(x) && x >= 1 && x <= 6);
      if (wDice.length < 3) return false;
      const wSum = wDice.reduce((a: number, b: number) => a + b, 0);

      return flatNums.some((rawN: string) => {
        const cleanBet = String(rawN).replace(/^dãy\s+[a-z]:\s*/i, '').trim();
        if (pType.includes('tổng') || pType.includes('tong')) {
          return parseInt(cleanBet, 10) === wSum;
        }
        if (pType.includes('tài') || pType.includes('tai') || pType.includes('xỉu') || pType.includes('xiu') || pType.includes('hoà') || pType.includes('hoa')) {
          const betLower = cleanBet.toLowerCase();
          if (betLower.includes('tài') || betLower.includes('tai')) return wSum >= 12 && wSum <= 18;
          if (betLower.includes('xỉu') || betLower.includes('xiu')) return wSum >= 3 && wSum <= 9;
          if (betLower.includes('hoà') || betLower.includes('hoa') || betLower.includes('hòa')) return wSum === 10 || wSum === 11;
          return false;
        }
        // Cơ bản
        const digits = cleanBet.replace(/\D/g, '');
        if (digits.length === 1) {
          const d = parseInt(digits, 10);
          return wDice.filter((x: number) => x === d).length >= 1;
        }
        if (digits.length === 2 && digits[0] === digits[1]) {
          const d = parseInt(digits[0], 10);
          return wDice.filter((x: number) => x === d).length >= 2;
        }
        if (digits.length === 3 && digits[0] === digits[1] && digits[1] === digits[2]) {
          const d = parseInt(digits[0], 10);
          return wDice.filter((x: number) => x === d).length === 3;
        }
        return false;
      });
    }

    // Mặc định: Không trúng nếu không khớp luật game
    return false;
  }, [isWinning, ticket?.items, ticket?.gameType, ticket?.playType, winningNumbersList]);

  const isKienThiet = ticket?.gameType?.startsWith('kienthiet');
  const isLode = ['xoso_3mien', 'lode', 'MB', 'MT', 'MN', 'mb', 'mt', 'mn', 'lode_3mien'].includes(ticket?.gameType);
  let ticketTypeStr = 'GAME';
  if (isKienThiet) {
    const parts = ticket.gameType.split('_');
    ticketTypeStr = parts[1] ? `KIẾN THIẾT ${parts[1].toUpperCase()}` : 'KIẾN THIẾT';
  } else if (isLode) {
    if (['MB', 'mb'].includes(ticket.gameType)) {
      ticketTypeStr = 'LÔ ĐỀ MIỀN BẮC';
    } else if (['MT', 'mt'].includes(ticket.gameType)) {
      ticketTypeStr = 'LÔ ĐỀ MIỀN TRUNG';
    } else if (['MN', 'mn'].includes(ticket.gameType)) {
      ticketTypeStr = 'LÔ ĐỀ MIỀN NAM';
    } else {
      ticketTypeStr = 'LÔ ĐỀ 3 MIỀN';
    }
  } else if (ticket?.gameType) {
    if (ticket.gameType === 'dientoan_123' || ticket.gameType === 'dientoan123') {
      ticketTypeStr = 'ĐIỆN TOÁN 1*2*3';
    } else if (ticket.gameType === 'bingo18' || ticket.gameType === 'bingo_18') {
      ticketTypeStr = 'BINGO 18';
    } else {
      ticketTypeStr = ticket.gameType.replace(/_/g, ' ').toUpperCase();
    }
  }

  const statusStr = isWinning ? 'Trúng thưởng' : (ticket?.status === 'pending' ? 'Chờ in' : (ticket?.status === 'completed' ? 'Hoàn thành' : 'Đã huỷ'));
  const formattedPrice = ticket?.totalCost ? ticket.totalCost.toLocaleString('vi-VN') + 'đ' : '0đ';
  const dateObj = new Date(ticket?.createdAt || Date.now());
  const timeStr = `⏰${String(dateObj.getHours()).padStart(2, '0')}:${String(dateObj.getMinutes()).padStart(2, '0')}:${String(dateObj.getSeconds()).padStart(2, '0')} - ${String(dateObj.getDate()).padStart(2, '0')}/${String(dateObj.getMonth() + 1).padStart(2, '0')}/${dateObj.getFullYear()}`;
  const prizeAmount = ticket?.prizeAmount ? ticket.prizeAmount.toLocaleString('vi-VN') + 'đ' : '0 đ';
  const getImageUrl = (path: string) => {
    if (!path) return '';
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    const baseURL = (api.defaults.baseURL as string) || '';
    const host = baseURL.replace(/\/api\/?$/, '');
    if (path.startsWith('/')) {
      return `${host}${path}`;
    }
    return `${host}/${path}`;
  };

  const hasRealImage = Boolean(
    ticket?.ticketImageUrl &&
    typeof ticket.ticketImageUrl === 'string' &&
    ticket.ticketImageUrl.trim().length > 0 &&
    !ticket.ticketImageUrl.includes('mock_ticket')
  );

  const imageUrl = hasRealImage ? { uri: getImageUrl(ticket.ticketImageUrl) } : null;

  // Kiểm tra từng số cược của người dùng trên dòng vé xem có trúng thưởng không để bôi đỏ
  const isLodeBetNumberMatch = useCallback((n: string, item?: any) => {
    if (!winningNumbersList || winningNumbersList.length === 0) return false;
    const cleanN = String(n || '').trim();
    if (!cleanN) return false;

    const gType = (ticket?.gameType || '').toLowerCase();
    if (gType === 'bingo18' || gType === 'bingo_18') {
      const pType = (item?.playType || ticket?.playType || '').toLowerCase();
      const wDice = winningNumbersList.map((x: any) => parseInt(String(x).trim(), 10)).filter((x: number) => !isNaN(x) && x >= 1 && x <= 6);
      if (wDice.length < 3) return false;
      const wSum = wDice.reduce((a: number, b: number) => a + b, 0);

      const cleanBet = cleanN.replace(/^dãy\s+[a-z]:\s*/i, '').trim();
      if (pType.includes('tổng') || pType.includes('tong')) {
        return parseInt(cleanBet, 10) === wSum;
      }
      if (pType.includes('tài') || pType.includes('tai') || pType.includes('xỉu') || pType.includes('xiu') || pType.includes('hoà') || pType.includes('hoa')) {
        const betLower = cleanBet.toLowerCase();
        if (betLower.includes('tài') || betLower.includes('tai')) return wSum >= 12 && wSum <= 18;
        if (betLower.includes('xỉu') || betLower.includes('xiu')) return wSum >= 3 && wSum <= 9;
        if (betLower.includes('hoà') || betLower.includes('hoa') || betLower.includes('hòa')) return wSum === 10 || wSum === 11;
        return false;
      }
      const digits = cleanBet.replace(/\D/g, '');
      if (digits.length === 1) {
        const d = parseInt(digits, 10);
        return wDice.filter((x: number) => x === d).length >= 1;
      }
      if (digits.length === 2 && digits[0] === digits[1]) {
        const d = parseInt(digits[0], 10);
        return wDice.filter((x: number) => x === d).length >= 2;
      }
      if (digits.length === 3 && digits[0] === digits[1] && digits[1] === digits[2]) {
        const d = parseInt(digits[0], 10);
        return wDice.filter((x: number) => x === d).length === 3;
      }
      return false;
    }

    const isLodeGame = ['xoso_3mien', 'lode', 'mb', 'mt', 'mn', 'lode_3mien'].includes(gType) || gType.startsWith('kienthiet');
    if (!isLodeGame) {
      return isNumberMatch(n);
    }

    const pType = (item?.playType || ticket?.playType || '').replace(/\s*\(.*?\)\s*/g, '').trim().toLowerCase();
    const w = winningNumbersList.map((num: any) => String(num || '').trim());
    const isMB = w.length >= 27 || gType.includes('mb') || (ticket?.region || '').toLowerCase() === 'mb';

    const special = w[0] || '';
    const specialPad2 = special.padStart(2, '0');
    const specialPad3 = special.padStart(3, '0');
    const specialPad4 = special.padStart(4, '0');
    const specialLast2 = specialPad2.slice(-2);
    const specialFirst2 = specialPad2.slice(0, 2);
    const specialLast3 = specialPad3.slice(-3);
    const specialFirst3 = specialPad3.slice(0, 3);
    const specialLast4 = specialPad4.slice(-4);
    const specialFirst4 = specialPad4.slice(0, 4);

    const g1 = w[1] || '';
    const g1Pad2 = g1.padStart(2, '0');
    const g1Pad3 = g1.padStart(3, '0');
    const g1Pad4 = g1.padStart(4, '0');
    const g1Last2 = g1Pad2.slice(-2);
    const g1First2 = g1Pad2.slice(0, 2);
    const g1Last3 = g1Pad3.slice(-3);
    const g1First3 = g1Pad3.slice(0, 3);
    const g1Last4 = g1Pad4.slice(-4);
    const g1First4 = g1Pad4.slice(0, 4);

    const pad2 = cleanN.padStart(2, '0');
    const pad3 = cleanN.padStart(3, '0');
    const pad4 = cleanN.padStart(4, '0');

    const allLast2Set = new Set(w.map(num => num.padStart(2, '0').slice(-2)));
    const allFirst2 = w.map(num => num.padStart(2, '0').slice(0, 2));

    let g3Pool: string[] = [];
    let g4Pool: string[] = [];
    let g5Pool: string[] = [];
    let g6Pool: string[] = [];
    let g7Pool: string[] = [];
    let g8Pool: string[] = [];

    if (isMB) {
      if (w.length >= 27) {
        g3Pool = [w[4], w[5], w[6], w[7], w[8], w[9]];
        g4Pool = [w[10], w[11], w[12], w[13]];
        g5Pool = [w[14], w[15], w[16], w[17], w[18], w[19]];
        g6Pool = [w[20], w[21], w[22]];
        g7Pool = [w[23], w[24], w[25], w[26]];
      }
    } else {
      if (w.length >= 18) {
        g3Pool = [w[3], w[4]];
        g4Pool = [w[5], w[6], w[7], w[8], w[9], w[10], w[11]];
        g5Pool = [w[12]];
        g6Pool = [w[13], w[14], w[15]];
        g7Pool = [w[16]];
        g8Pool = [w[17]];
      }
    }
    const g8 = g8Pool[0] || w[17] || w[w.length - 1] || '';

    // 0. Lô trượt (Xiên 4, 6, 8, 10): Trúng khi số KHÔNG nằm trong kết quả
    if (pType.includes('trượt') || pType.includes('truot')) {
      if (cleanN.includes('&')) {
        const parts = cleanN.split('&').map(p => p.trim().padStart(2, '0')).filter(p => /^\d{2}$/.test(p));
        return parts.length >= 2 && parts.every(p => !allLast2Set.has(p));
      }
      return !allLast2Set.has(pad2);
    }

    // 1. Xiên 3 G1 / Xiên 3 càng giải 1
    if (pType.includes('xiên 3 g1') || pType.includes('xien 3 g1') || pType.includes('xiên 3 càng giải 1') || pType.includes('xien 3 cang giai 1') || pType.includes('xiên 3 giải 1') || pType.includes('xien 3 giai 1')) {
      return g1Last3.includes(cleanN);
    }
    // 2. Xiên 3 ĐB / Xiên 3 càng ĐB
    if (pType.includes('xiên 3 đb') || pType.includes('xien 3 db') || pType.includes('xiên 3 càng đb') || pType.includes('xien 3 cang db')) {
      return specialLast3.includes(cleanN);
    }
    // 3. Xiên 4 G1 / Xiên 4 càng giải 1
    if (pType.includes('xiên 4 g1') || pType.includes('xien 4 g1') || pType.includes('xiên 4 càng giải 1') || pType.includes('xien 4 cang giai 1') || pType.includes('xiên 4 giải 1') || pType.includes('xien 4 giai 1')) {
      return g1Last4.includes(cleanN);
    }
    // 4. Xiên 4 ĐB / Xiên 4 càng ĐB
    if (pType.includes('xiên 4 đb') || pType.includes('xien 4 db') || pType.includes('xiên 4 càng đb') || pType.includes('xien 4 cang db')) {
      return specialLast4.includes(cleanN);
    }
    // 5. Xiên G1 / Xiên giải 1
    if (pType.includes('xiên g1') || pType.includes('xiên giải 1') || pType.includes('xien g1') || pType.includes('xien giai 1') || pType.includes('xiên giải nhất')) {
      return g1Last2.includes(cleanN);
    }
    // 6. Xiên ĐB
    if (pType.includes('xiên đb') || pType.includes('xien db')) {
      return specialLast2.includes(cleanN);
    }

    // 6.5. Đảo 2 số / 3 càng đảo / 4 càng đảo (kiểm tra Đầu trước)
    if (pType.includes('4c đảo đầu g1') || pType.includes('4c dao dau g1') || pType.includes('4 càng đảo đầu g1') || pType.includes('4 càng đảo đầu giải 1')) {
      return isPermDigits(pad4.slice(-4), g1First4);
    }
    if (pType.includes('4c đảo đầu đb') || pType.includes('4c dao dau db') || pType.includes('4 càng đảo đầu đb')) {
      return isPermDigits(pad4.slice(-4), specialFirst4);
    }
    if (pType.includes('4c đảo g1') || pType.includes('4c dao g1') || pType.includes('4 càng đảo g1') || pType.includes('4 càng đảo giải 1')) {
      return isPermDigits(pad4.slice(-4), g1Last4);
    }
    if (pType.includes('4c đảo đb') || pType.includes('4c dao db') || pType.includes('4 càng đảo đb')) {
      return isPermDigits(pad4.slice(-4), specialLast4);
    }
    if (pType.includes('3c đảo đầu g1') || pType.includes('3c dao dau g1') || pType.includes('3 càng đảo đầu g1') || pType.includes('3 càng đảo đầu giải 1')) {
      return isPermDigits(pad3.slice(-3), g1First3);
    }
    if (pType.includes('3c đảo đầu đb') || pType.includes('3c dao dau db') || pType.includes('3 càng đảo đầu đb')) {
      return isPermDigits(pad3.slice(-3), specialFirst3);
    }
    if (pType.includes('3c đảo g1') || pType.includes('3c dao g1') || pType.includes('3 càng đảo g1') || pType.includes('3 càng đảo giải 1')) {
      return isPermDigits(pad3.slice(-3), g1Last3);
    }
    if (pType.includes('3c đảo đb') || pType.includes('3c dao db') || pType.includes('3 càng đảo đb')) {
      return isPermDigits(pad3.slice(-3), specialLast3);
    }
    if (pType.includes('đảo đầu g1') || pType.includes('dao dau g1') || pType.includes('đảo đầu giải 1')) {
      return isPermDigits(pad2.slice(-2), g1First2);
    }
    if (pType.includes('đảo đầu đb') || pType.includes('dao dau db')) {
      return isPermDigits(pad2.slice(-2), specialFirst2);
    }
    if (pType.includes('đảo g1') || pType.includes('dao g1') || pType.includes('đảo giải 1')) {
      return isPermDigits(pad2.slice(-2), g1Last2);
    }
    if (pType.includes('đảo đb') || pType.includes('dao db')) {
      return isPermDigits(pad2.slice(-2), specialLast2);
    }

    // 7. Đề đầu ĐB (check trước Đề ĐB)
    if (pType.includes('đề đầu đb') || pType.includes('de dau db') || pType.includes('đề đầu đặc biệt') || pType.includes('de dau dac biet')) {
      return pad2 === specialFirst2;
    }
    // 8. Đề ĐB
    if (pType.includes('đề đb') || pType.includes('de db') || pType === 'đề đặc biệt' || pType === 'de dac biet') {
      return pad2 === specialLast2;
    }
    // 9. Đề đầu G1 (check trước Đề G1)
    if (pType.includes('đề đầu g1') || pType.includes('de dau g1') || pType.includes('đề đầu giải 1') || pType.includes('de dau giai 1') || pType.includes('đề đầu giải nhất')) {
      return pad2 === g1First2;
    }
    // 10. Đề G1
    if (pType.includes('đề g1') || pType.includes('de g1') || pType.includes('đề giải 1') || pType.includes('de giai 1') || pType.includes('đề giải nhất')) {
      return pad2 === g1Last2;
    }
    // 11. Đề giải 7
    if (pType.includes('đề giải 7') || pType.includes('de giai 7') || pType.includes('đề g7') || pType.includes('de g7')) {
      return g7Pool.some(x => x.padStart(2, '0').slice(-2) === pad2);
    }
    // 12. Đề giải 8
    if (pType.includes('đề giải 8') || pType.includes('de giai 8') || pType.includes('đề g8') || pType.includes('de g8')) {
      return g8.padStart(2, '0').slice(-2) === pad2;
    }
    // 13. Đề đầu đuôi
    if (pType.includes('đề đầu đuôi') || pType.includes('de dau duoi')) {
      const other2 = isMB ? g7Pool.map(x => x.padStart(2, '0').slice(-2)) : [g8.padStart(2, '0').slice(-2)];
      return pad2 === specialLast2 || other2.includes(pad2);
    }
    // 14. Đề đầu (hàng chục giải ĐB)
    if ((pType === 'đề đầu' || pType === 'de dau') && !pType.includes('đb') && !pType.includes('g1') && !pType.includes('giải 1')) {
      return cleanN === special.slice(-2, -1);
    }
    // 15. Đề đuôi (hàng đơn vị giải ĐB)
    if ((pType === 'đề đuôi' || pType === 'de duoi') && !pType.includes('đb') && !pType.includes('g1') && !pType.includes('giải 1')) {
      return cleanN === special.slice(-1);
    }
    // 16. 3 Càng đầu ĐB (check trước 3 Càng ĐB)
    if (pType.includes('3 càng đầu đb') || pType.includes('3 cang dau db')) {
      return pad3 === specialFirst3;
    }
    // 17. 3 Càng ĐB
    if (pType.includes('3 càng đb') || pType.includes('3 cang db') || pType === '3 càng' || pType === '3 cang') {
      return pad3 === specialLast3;
    }
    // 18. 3 Càng đầu G1 / 3 Càng đầu giải 1 (check trước 3 Càng G1)
    if (pType.includes('3 càng đầu g1') || pType.includes('3 cang dau g1') || pType.includes('3 càng đầu giải 1') || pType.includes('3 cang dau giai 1') || pType.includes('3 càng đầu giải nhất')) {
      return pad3 === g1First3;
    }
    // 19. 3 Càng G1 / 3 Càng giải 1
    if (pType.includes('3 càng g1') || pType.includes('3 cang g1') || pType.includes('3 càng giải 1') || pType.includes('3 cang giai 1') || pType.includes('3 càng giải nhất')) {
      return pad3 === g1Last3;
    }
    // 20. 3 Càng giải 6 (MB)
    if (pType.includes('3 càng giải 6') || pType.includes('3 cang giai 6') || pType.includes('3 càng g6')) {
      return g6Pool.some(x => x.padStart(3, '0').slice(-3) === pad3);
    }
    // 21. 3 Càng giải 7 (MN/MT)
    if (pType.includes('3 càng giải 7') || pType.includes('3 cang giai 7') || pType.includes('3 càng g7')) {
      return g7Pool.some(x => x.padStart(3, '0').slice(-3) === pad3);
    }
    // 22. 3 Càng đầu đuôi
    if (pType.includes('3 càng đầu đuôi') || pType.includes('3 cang dau duoi')) {
      return pad3 === specialLast3 || (isMB ? g6Pool.some(x => x.padStart(3, '0').slice(-3) === pad3) : g7Pool.some(x => x.padStart(3, '0').slice(-3) === pad3));
    }
    // 23. 4 Càng đầu ĐB (check trước 4 Càng ĐB)
    if (pType.includes('4 càng đầu đb') || pType.includes('4 cang dau db')) {
      return pad4 === specialFirst4;
    }
    // 24. 4 Càng ĐB
    if (pType.includes('4 càng đb') || pType.includes('4 cang db') || pType === '4 càng' || pType === '4 cang') {
      return pad4 === specialLast4;
    }
    // 25. 4 Càng đầu G1 / 4 Càng đầu giải 1 (check trước 4 Càng G1)
    if (pType.includes('4 càng đầu g1') || pType.includes('4 cang dau g1') || pType.includes('4 càng đầu giải 1') || pType.includes('4 cang dau giai 1') || pType.includes('4 càng đầu giải nhất')) {
      return pad4 === g1First4;
    }
    // 26. 4 Càng G1 / 4 Càng giải 1
    if (pType.includes('4 càng g1') || pType.includes('4 cang g1') || pType.includes('4 càng giải 1') || pType.includes('4 cang giai 1') || pType.includes('4 càng giải nhất')) {
      return pad4 === g1Last4;
    }
    // 27. Lô xiên (Xiên 2, 3, 4)
    if (pType.includes('xiên') || pType.includes('xien')) {
      if (cleanN.includes('&')) {
        const parts = cleanN.split('&').map(p => p.trim().padStart(2, '0')).filter(p => /^\d{2}$/.test(p));
        return parts.length >= 2 && parts.every(p => allLast2Set.has(p));
      }
      return allLast2Set.has(pad2);
    }
    // 28. Lô giải 3, 4, 5, 6
    if (pType.includes('lô giải 3') || pType.includes('lo giai 3')) {
      return g3Pool.some(x => x.padStart(2, '0').slice(-2) === pad2);
    }
    if (pType.includes('lô giải 4') || pType.includes('lo giai 4')) {
      return g4Pool.some(x => x.padStart(2, '0').slice(-2) === pad2);
    }
    if (pType.includes('lô giải 5') || pType.includes('lo giai 5')) {
      return g5Pool.some(x => x.padStart(2, '0').slice(-2) === pad2);
    }
    if (pType.includes('lô giải 6') || pType.includes('lo giai 6')) {
      return g6Pool.some(x => x.padStart(2, '0').slice(-2) === pad2);
    }
    // 29. Lô 2 đầu số / Lô 2 số đầu 1k
    if (
      pType.includes('lô 2 đầu số') || pType.includes('lo 2 dau so') ||
      pType.includes('lô 2 số đầu') || pType.includes('lo 2 so dau') ||
      pType.includes('lô đầu số') || pType.includes('lo dau so')
    ) {
      return allFirst2.includes(pad2);
    }
    // 30. Bao Lô 3 số, 4 số
    if (pType.includes('lô 3 số') || pType.includes('lo 3 so') || cleanN.length === 3) {
      return w.some(num => num.length >= 3 && num.slice(-3) === pad3);
    }
    if (pType.includes('lô 4 số') || pType.includes('lo 4 so') || cleanN.length === 4) {
      return w.some(num => num.length >= 4 && num.slice(-4) === pad4);
    }
    // Mặc định: Bao Lô 2 số
    return allLast2Set.has(pad2);
  }, [winningNumbersList, ticket?.gameType, ticket?.playType, ticket?.region, isNumberMatch]);

  // Kiểm tra một con số trên bảng kết quả xem có phải số trúng của vé không để highlight "Trúng"
  const isResultNumberHit = useCallback((winNum: string, rowLabel?: string, digitIdx?: number) => {
    if (!winNum || typeof winNum !== 'string') return false;
    const cleanWin = winNum.trim();
    if (!cleanWin) return false;

    // QUY TẮC BẤT DI BẤT DỊCH: Nếu vé KHÔNG TRÚNG, TUYỆT ĐỐI KHÔNG highlight "Trúng" trên bảng kết quả!
    // Tránh việc vé không trúng mà trên bảng xổ số lại highlight "Trúng" lung tung gây hiểu nhầm
    if (!isWinning) return false;

    const gType = (ticket?.gameType || '').toLowerCase();
    const pType = (ticket?.playType || '').replace(/\s*\(.*?\)\s*/g, '').trim().toLowerCase();

    // 1. Nhóm game Lô Đề & Xổ Số 3 Miền (xoso_3mien, lode, MB, MT, MN, kienthiet...)
    const isLodeGame = ['xoso_3mien', 'lode', 'mb', 'mt', 'mn', 'lode_3mien'].includes(gType) || gType.startsWith('kienthiet');
    if (isLodeGame) {
      const label = (rowLabel || '').trim();
      const isMB = winningNumbersList.length >= 27 || gType.includes('mb') || (ticket?.region || '').toLowerCase() === 'mb';

      // 1. Lô Trượt: Không tích số nào trên bảng kết quả (vì số trượt là số không về)
      if (pType.includes('trượt') || pType.includes('truot')) {
        return false;
      }

      // 2. Lô Giải 3 (MB)
      if (pType.includes('lô giải 3') || pType.includes('lo giai 3')) {
        if (label !== 'Giải Ba') return false;
        return userBetNumbers.has(cleanWin.slice(-2));
      }

      // 3. Lô Giải 4
      if (pType.includes('lô giải 4') || pType.includes('lo giai 4')) {
        if (label !== 'Giải Tư') return false;
        return userBetNumbers.has(cleanWin.slice(-2));
      }

      // 4. Lô Giải 5 (MB)
      if (pType.includes('lô giải 5') || pType.includes('lo giai 5')) {
        if (label !== 'Giải Năm') return false;
        return userBetNumbers.has(cleanWin.slice(-2));
      }

      // 5. Lô Giải 6
      if (pType.includes('lô giải 6') || pType.includes('lo giai 6')) {
        if (label !== 'Giải Sáu') return false;
        return userBetNumbers.has(cleanWin.slice(-2));
      }

      // 6. Lô 2 đầu số / Lô 2 số đầu 1k / Lô 2 số đầu: TÍCH VÀO 2 SỐ ĐẦU
      if (
        pType.includes('lô 2 đầu số') || pType.includes('lo 2 dau so') ||
        pType.includes('lô 2 số đầu') || pType.includes('lo 2 so dau') ||
        pType.includes('lô đầu số') || pType.includes('lo dau so')
      ) {
        return userBetNumbers.has(cleanWin.padStart(2, '0').slice(0, 2));
      }

      // 7. Lô 2 số / Lô 2 số 1k (Bao lô 2 số thông thường): TÍCH VÀO 2 SỐ CUỐI
      if (pType === 'lô 2 số 1k' || pType === 'lo 2 so 1k' || pType === 'lô 2 số' || pType === 'lo 2 so' || pType === 'bao lô' || pType === 'bao lo') {
        return userBetNumbers.has(cleanWin.slice(-2));
      }

      // 8. Đề đầu: 1 chữ số hàng chục của giải Đặc biệt
      if ((pType === 'đề đầu' || pType === 'de dau') && !pType.includes('đb') && !pType.includes('g1') && !pType.includes('giải 1')) {
        if (label !== 'Đặc biệt') return false;
        return userBetNumbers.has(cleanWin.slice(-2, -1));
      }

      // 9. Đề đuôi: 1 chữ số hàng đơn vị của giải Đặc biệt
      if ((pType === 'đề đuôi' || pType === 'de duoi') && !pType.includes('đb') && !pType.includes('g1') && !pType.includes('giải 1')) {
        if (label !== 'Đặc biệt') return false;
        return userBetNumbers.has(cleanWin.slice(-1));
      }

      // 10. Đề đầu ĐB: 2 chữ số đầu của giải Đặc biệt
      if (pType.includes('đề đầu đb') || pType.includes('de dau db')) {
        if (label !== 'Đặc biệt') return false;
        return userBetNumbers.has(cleanWin.slice(0, 2));
      }

      // 11. Đề ĐB / Đề Đặc biệt: 2 chữ số cuối của giải Đặc biệt
      if (pType.includes('đề đb') || pType.includes('de db') || pType === 'đề đặc biệt' || pType === 'de dac biet') {
        if (label !== 'Đặc biệt') return false;
        return userBetNumbers.has(cleanWin.slice(-2));
      }

      // 12. Đề đầu G1 / Đề đầu giải 1: 2 chữ số đầu của giải Nhất
      if (pType.includes('đề đầu g1') || pType.includes('de dau g1') || pType.includes('đề đầu giải 1') || pType.includes('de dau giai 1')) {
        if (label !== 'Giải Nhất') return false;
        return userBetNumbers.has(cleanWin.slice(0, 2));
      }

      // 13. Đề G1 / Đề giải 1: 2 chữ số cuối của giải Nhất
      if (pType.includes('đề g1') || pType.includes('de g1') || pType.includes('đề giải 1') || pType.includes('de giai 1')) {
        if (label !== 'Giải Nhất') return false;
        return userBetNumbers.has(cleanWin.slice(-2));
      }

      // 14. Đề giải 7 (MB)
      if (pType.includes('đề giải 7') || pType.includes('de giai 7') || pType.includes('đề g7')) {
        if (label !== 'Giải Bảy') return false;
        return userBetNumbers.has(cleanWin.slice(-2));
      }

      // 15. Đề giải 8 (MN/MT)
      if (pType.includes('đề giải 8') || pType.includes('de giai 8') || pType.includes('đề g8')) {
        if (label !== 'Giải Tám') return false;
        return userBetNumbers.has(cleanWin.slice(-2));
      }

      // 16. Đề đầu đuôi: GĐB hoặc (MB: Giải 7; MN/MT: Giải 8)
      if (pType.includes('đề đầu đuôi') || pType.includes('de dau duoi')) {
        if (label === 'Đặc biệt' || (isMB ? label === 'Giải Bảy' : label === 'Giải Tám')) {
          return userBetNumbers.has(cleanWin.slice(-2));
        }
        return false;
      }

      // 17. Xiên ĐB (1 chữ số nằm trong 2 số cuối giải ĐB)
      if ((pType.includes('xiên đb') || pType.includes('xien db')) && !pType.includes('3') && !pType.includes('4')) {
        if (label !== 'Đặc biệt') return false;
        const last2 = cleanWin.slice(-2);
        for (const bet of userBetNumbers) {
          if (bet && last2.includes(bet)) return true;
        }
        return false;
      }

      // 18. Xiên G1 / Xiên giải 1 (1 chữ số nằm trong 2 số cuối giải 1)
      if ((pType.includes('xiên g1') || pType.includes('xien g1') || pType.includes('xiên giải 1') || pType.includes('xien giai 1')) && !pType.includes('3') && !pType.includes('4')) {
        if (label !== 'Giải Nhất') return false;
        const last2 = cleanWin.slice(-2);
        for (const bet of userBetNumbers) {
          if (bet && last2.includes(bet)) return true;
        }
        return false;
      }

      // 19. Xiên 3 ĐB / Xiên 3 càng ĐB (1 chữ số nằm trong 3 số cuối giải ĐB)
      if (
        pType.includes('xiên 3 càng đb') || pType.includes('xien 3 cang db') ||
        pType.includes('xiên 3 đb') || pType.includes('xien 3 db')
      ) {
        if (label !== 'Đặc biệt') return false;
        const last3 = cleanWin.slice(-3);
        for (const bet of userBetNumbers) {
          if (bet && last3.includes(bet)) return true;
        }
        return false;
      }

      // 20. Xiên 3 G1 / Xiên 3 càng giải 1 (1 chữ số nằm trong 3 số cuối giải 1)
      if (
        pType.includes('xiên 3 càng giải 1') || pType.includes('xien 3 cang giai 1') ||
        pType.includes('xiên 3 g1') || pType.includes('xien 3 g1') ||
        pType.includes('xiên 3 giải 1') || pType.includes('xien 3 giai 1')
      ) {
        if (label !== 'Giải Nhất') return false;
        const last3 = cleanWin.slice(-3);
        for (const bet of userBetNumbers) {
          if (bet && last3.includes(bet)) return true;
        }
        return false;
      }

      // 21. Xiên 4 ĐB / Xiên 4 càng ĐB (1 chữ số nằm trong 4 số cuối giải ĐB)
      if (
        pType.includes('xiên 4 càng đb') || pType.includes('xien 4 cang db') ||
        pType.includes('xiên 4 đb') || pType.includes('xien 4 db')
      ) {
        if (label !== 'Đặc biệt') return false;
        const last4 = cleanWin.slice(-4);
        for (const bet of userBetNumbers) {
          if (bet && last4.includes(bet)) return true;
        }
        return false;
      }

      // 22. Xiên 4 G1 / Xiên 4 càng giải 1 (1 chữ số nằm trong 4 số cuối giải 1)
      if (
        pType.includes('xiên 4 càng giải 1') || pType.includes('xien 4 cang giai 1') ||
        pType.includes('xiên 4 g1') || pType.includes('xien 4 g1') ||
        pType.includes('xiên 4 giải 1') || pType.includes('xien 4 giai 1')
      ) {
        if (label !== 'Giải Nhất') return false;
        const last4 = cleanWin.slice(-4);
        for (const bet of userBetNumbers) {
          if (bet && last4.includes(bet)) return true;
        }
        return false;
      }

      // 22.5. Đảo 2 số / 3 càng đảo / 4 càng đảo (kiểm tra Đầu trước)
      if (pType.includes('4c đảo đầu g1') || pType.includes('4c dao dau g1') || pType.includes('4 càng đảo đầu g1') || pType.includes('4 càng đảo đầu giải 1')) {
        if (label !== 'Giải Nhất') return false;
        const target = cleanWin.slice(0, 4);
        return Array.from(userBetNumbers).some(bet => isPermDigits(String(bet).trim().padStart(4, '0').slice(-4), target));
      }
      if (pType.includes('4c đảo đầu đb') || pType.includes('4c dao dau db') || pType.includes('4 càng đảo đầu đb')) {
        if (label !== 'Đặc biệt') return false;
        const target = cleanWin.slice(0, 4);
        return Array.from(userBetNumbers).some(bet => isPermDigits(String(bet).trim().padStart(4, '0').slice(-4), target));
      }
      if (pType.includes('4c đảo g1') || pType.includes('4c dao g1') || pType.includes('4 càng đảo g1') || pType.includes('4 càng đảo giải 1')) {
        if (label !== 'Giải Nhất') return false;
        const target = cleanWin.slice(-4);
        return Array.from(userBetNumbers).some(bet => isPermDigits(String(bet).trim().padStart(4, '0').slice(-4), target));
      }
      if (pType.includes('4c đảo đb') || pType.includes('4c dao db') || pType.includes('4 càng đảo đb')) {
        if (label !== 'Đặc biệt') return false;
        const target = cleanWin.slice(-4);
        return Array.from(userBetNumbers).some(bet => isPermDigits(String(bet).trim().padStart(4, '0').slice(-4), target));
      }
      if (pType.includes('3c đảo đầu g1') || pType.includes('3c dao dau g1') || pType.includes('3 càng đảo đầu g1') || pType.includes('3 càng đảo đầu giải 1')) {
        if (label !== 'Giải Nhất') return false;
        const target = cleanWin.slice(0, 3);
        return Array.from(userBetNumbers).some(bet => isPermDigits(String(bet).trim().padStart(3, '0').slice(-3), target));
      }
      if (pType.includes('3c đảo đầu đb') || pType.includes('3c dao dau db') || pType.includes('3 càng đảo đầu đb')) {
        if (label !== 'Đặc biệt') return false;
        const target = cleanWin.slice(0, 3);
        return Array.from(userBetNumbers).some(bet => isPermDigits(String(bet).trim().padStart(3, '0').slice(-3), target));
      }
      if (pType.includes('3c đảo g1') || pType.includes('3c dao g1') || pType.includes('3 càng đảo g1') || pType.includes('3 càng đảo giải 1')) {
        if (label !== 'Giải Nhất') return false;
        const target = cleanWin.slice(-3);
        return Array.from(userBetNumbers).some(bet => isPermDigits(String(bet).trim().padStart(3, '0').slice(-3), target));
      }
      if (pType.includes('3c đảo đb') || pType.includes('3c dao db') || pType.includes('3 càng đảo đb')) {
        if (label !== 'Đặc biệt') return false;
        const target = cleanWin.slice(-3);
        return Array.from(userBetNumbers).some(bet => isPermDigits(String(bet).trim().padStart(3, '0').slice(-3), target));
      }
      if (pType.includes('đảo đầu g1') || pType.includes('dao dau g1') || pType.includes('đảo đầu giải 1')) {
        if (label !== 'Giải Nhất') return false;
        const target = cleanWin.slice(0, 2);
        return Array.from(userBetNumbers).some(bet => isPermDigits(String(bet).trim().padStart(2, '0').slice(-2), target));
      }
      if (pType.includes('đảo đầu đb') || pType.includes('dao dau db')) {
        if (label !== 'Đặc biệt') return false;
        const target = cleanWin.slice(0, 2);
        return Array.from(userBetNumbers).some(bet => isPermDigits(String(bet).trim().padStart(2, '0').slice(-2), target));
      }
      if (pType.includes('đảo g1') || pType.includes('dao g1') || pType.includes('đảo giải 1')) {
        if (label !== 'Giải Nhất') return false;
        const target = cleanWin.slice(-2);
        return Array.from(userBetNumbers).some(bet => isPermDigits(String(bet).trim().padStart(2, '0').slice(-2), target));
      }
      if (pType.includes('đảo đb') || pType.includes('dao db')) {
        if (label !== 'Đặc biệt') return false;
        const target = cleanWin.slice(-2);
        return Array.from(userBetNumbers).some(bet => isPermDigits(String(bet).trim().padStart(2, '0').slice(-2), target));
      }

      // 23. 3 Càng đầu ĐB: 3 chữ số đầu của giải Đặc biệt
      if (pType.includes('3 càng đầu đb') || pType.includes('3 cang dau db')) {
        if (label !== 'Đặc biệt') return false;
        return userBetNumbers.has(cleanWin.slice(0, 3));
      }

      // 24. 3 Càng ĐB: 3 chữ số cuối của giải Đặc biệt
      if (pType === '3 càng đb' || pType === '3 cang db' || pType === '3 càng' || pType === '3 cang') {
        if (label !== 'Đặc biệt') return false;
        return userBetNumbers.has(cleanWin.slice(-3));
      }

      // 25. 3 Càng đầu G1 / 3 Càng đầu giải 1: 3 chữ số đầu của giải Nhất
      if (pType.includes('3 càng đầu g1') || pType.includes('3 cang dau g1') || pType.includes('3 càng đầu giải 1') || pType.includes('3 cang dau giai 1')) {
        if (label !== 'Giải Nhất') return false;
        return userBetNumbers.has(cleanWin.slice(0, 3));
      }

      // 26. 3 Càng G1 / 3 Càng giải 1: 3 chữ số cuối của giải Nhất
      if (pType === '3 càng g1' || pType === '3 cang g1' || pType === '3 càng giải 1' || pType === '3 cang giai 1') {
        if (label !== 'Giải Nhất') return false;
        return userBetNumbers.has(cleanWin.slice(-3));
      }

      // 27. 3 Càng giải 6 (MB)
      if (pType.includes('3 càng giải 6') || pType.includes('3 cang giai 6') || pType.includes('3 càng g6')) {
        if (label !== 'Giải Sáu') return false;
        return userBetNumbers.has(cleanWin.slice(-3));
      }

      // 28. 3 Càng giải 7 (MN/MT)
      if (pType.includes('3 càng giải 7') || pType.includes('3 cang giai 7') || pType.includes('3 càng g7')) {
        if (label !== 'Giải Bảy') return false;
        return userBetNumbers.has(cleanWin.slice(-3));
      }

      // 29. 3 Càng đầu đuôi: GĐB (3 số cuối) hoặc (MB: Giải Sáu; MN/MT: Giải Bảy)
      if (pType.includes('3 càng đầu đuôi') || pType.includes('3 cang dau duoi')) {
        if (label === 'Đặc biệt' || (isMB ? label === 'Giải Sáu' : label === 'Giải Bảy')) {
          return userBetNumbers.has(cleanWin.slice(-3));
        }
        return false;
      }

      // 30. 4 Càng đầu ĐB: 4 chữ số đầu của giải Đặc biệt
      if (pType.includes('4 càng đầu đb') || pType.includes('4 cang dau db')) {
        if (label !== 'Đặc biệt') return false;
        return userBetNumbers.has(cleanWin.slice(0, 4));
      }

      // 31. 4 Càng ĐB: 4 chữ số cuối của giải Đặc biệt
      if (pType === '4 càng đb' || pType === '4 cang db' || pType === '4 càng' || pType === '4 cang') {
        if (label !== 'Đặc biệt') return false;
        return userBetNumbers.has(cleanWin.slice(-4));
      }

      // 32. 4 Càng đầu G1 / 4 Càng đầu giải 1: 4 chữ số đầu của giải Nhất
      if (pType.includes('4 càng đầu g1') || pType.includes('4 cang dau g1') || pType.includes('4 càng đầu giải 1')) {
        if (label !== 'Giải Nhất') return false;
        return userBetNumbers.has(cleanWin.slice(0, 4));
      }

      // 33. 4 Càng G1 / 4 Càng giải 1: 4 chữ số cuối của giải Nhất
      if (pType === '4 càng g1' || pType === '4 cang g1' || pType === '4 càng giải 1' || pType === '4 cang giai 1') {
        if (label !== 'Giải Nhất') return false;
        return userBetNumbers.has(cleanWin.slice(-4));
      }

      // 34. Lô xiên (Xiên 2, Xiên 3, Xiên 4): CHỈ highlight các số thuộc những bộ xiên THỰC SỰ TRÚNG
      if (
        (pType.includes('xiên 2') || pType.includes('xien 2') ||
         pType.includes('xiên 3') || pType.includes('xien 3') ||
         pType.includes('xiên 4') || pType.includes('xien 4') ||
         pType === 'xiên' || pType === 'xien' || pType === 'lô xiên' || pType === 'lo xien') &&
        !pType.includes('đb') && !pType.includes('db') &&
        !pType.includes('giải 1') && !pType.includes('g1') &&
        !pType.includes('3 càng') && !pType.includes('4 càng')
      ) {
        return winningXienNumbers.has(cleanWin.slice(-2));
      }

      // 35. Lô 3 số
      if (pType.includes('lô 3 số') || pType.includes('lo 3 so')) {
        return cleanWin.length >= 3 && userBetNumbers.has(cleanWin.slice(-3));
      }

      // 36. Lô 4 số
      if (pType.includes('lô 4 số') || pType.includes('lo 4 so')) {
        return cleanWin.length >= 4 && userBetNumbers.has(cleanWin.slice(-4));
      }

      // Mặc định: Lô 2 số thông thường
      return userBetNumbers.has(cleanWin.slice(-2));
    }

    // 2. Bingo 18: Highlight chuẩn xác theo luật game
    if (gType === 'bingo18' || gType === 'bingo_18') {
      const dieVal = parseInt(cleanWin, 10);
      if (isNaN(dieVal)) return false;

      const pType = (ticket?.playType || '').toLowerCase();
      const wDice = winningNumbersList.map((x: any) => parseInt(String(x).trim(), 10)).filter((x: number) => !isNaN(x) && x >= 1 && x <= 6);
      const wSum = wDice.reduce((a: number, b: number) => a + b, 0);

      // Nếu là Cộng tổng:
      if (pType.includes('tổng') || pType.includes('tong')) {
        const isSumWon = Array.from(userBetNumbers).some((b: string) => {
          const betNum = parseInt(b.replace(/^dãy\s+[a-z]:\s*/i, '').trim(), 10);
          return betNum === wSum;
        });
        return isSumWon;
      }
      // Nếu là Tài Xỉu Hoà:
      if (pType.includes('tài') || pType.includes('tai') || pType.includes('xỉu') || pType.includes('xiu') || pType.includes('hoà') || pType.includes('hoa')) {
        const isTxWon = Array.from(userBetNumbers).some((b: string) => {
          const betLower = b.replace(/^dãy\s+[a-z]:\s*/i, '').trim().toLowerCase();
          if (betLower.includes('tài') || betLower.includes('tai')) return wSum >= 12 && wSum <= 18;
          if (betLower.includes('xỉu') || betLower.includes('xiu')) return wSum >= 3 && wSum <= 9;
          if (betLower.includes('hoà') || betLower.includes('hoa') || betLower.includes('hòa')) return wSum === 10 || wSum === 11;
          return false;
        });
        return isTxWon;
      }

      // Nếu là Cơ bản (1 số, 2 số trùng, 3 số trùng):
      return Array.from(userBetNumbers).some((b: string) => {
        const cleanBet = b.replace(/^dãy\s+[a-z]:\s*/i, '').trim();
        const digits = cleanBet.replace(/\D/g, '');
        if (digits.length === 1) {
          return parseInt(digits, 10) === dieVal && wDice.includes(dieVal);
        }
        if (digits.length === 2 && digits[0] === digits[1]) {
          const d = parseInt(digits[0], 10);
          return d === dieVal && wDice.filter((x: number) => x === d).length >= 2;
        }
        if (digits.length === 3 && digits[0] === digits[1] && digits[1] === digits[2]) {
          const d = parseInt(digits[0], 10);
          return d === dieVal && wDice.filter((x: number) => x === d).length === 3;
        }
        return false;
      });
    }

    // 3. Thần Tài 4: highlight đúng các vị trí chữ số trúng trên kết quả
    if ((gType === 'than_tai_4' || gType === 'than_tai') && !pType.includes('1-2-3') && !pType.includes('1*2*3')) {
      const boards = ticket?.items && ticket.items.length > 0
        ? ticket.items
        : [{ numbers: ticket?.numbers || [] }];
      if (typeof digitIdx === 'number' && winningNumbersList.length === 4) {
        return boards.some((b: any) => {
          const bNums = Array.isArray(b?.numbers)
            ? b.numbers.flatMap((n: any) => String(n).trim().split(/\s+/)).filter(Boolean)
            : [];
          const flags = getThanTai4HitFlags(bNums, winningNumbersList);
          return Boolean(flags && flags.length === 4 && flags[digitIdx]);
        });
      }
      return false;
    }

    // 3.5. Điện toán 1*2*3: highlight đúng bộ số trúng (Bộ 1 / Bộ 2 / Bộ 3)
    if (gType === 'dientoan_123' || gType === 'dientoan123' || pType.includes('1-2-3') || pType.includes('1*2*3')) {
      const boards = ticket?.items && ticket.items.length > 0
        ? ticket.items
        : [{ numbers: ticket?.numbers || [] }];
      if (typeof digitIdx === 'number' && winningNumbersList.length >= 3) {
        return boards.some((b: any) => {
          const bNums = Array.isArray(b?.numbers)
            ? b.numbers.flatMap((n: any) => String(n).trim().split(/\s+/)).filter(Boolean)
            : [];
          const flags = getDt123HitFlags(bNums, winningNumbersList);
          if (!flags) return false;
          if (digitIdx === 0) return flags[0];
          if (digitIdx === 1) return flags[1] || flags[2];
          if (digitIdx === 2) return flags[3] || flags[4] || flags[5];
          return false;
        });
      }
      return false;
    }

    // 3.8. Các game Lô tô điện toán theo KQXS Miền Bắc (bao_loto_2, loto_235, loto_cap, truot_loto)
    if (gType === 'truot_loto') {
      return false;
    }
    if (gType === 'loto_cap') {
      return winningXienNumbers.has(cleanWin.padStart(2, '0').slice(-2));
    }
    if (gType === 'bao_loto_2') {
      return userBetNumbers.has(cleanWin.padStart(2, '0').slice(-2));
    }
    if (gType === 'loto_235') {
      if (pType.includes('bao 2')) {
        return userBetNumbers.has(cleanWin.padStart(2, '0').slice(-2));
      }
      const label = (rowLabel || '').trim();
      if (pType.includes('5 số') || pType.includes('5 so')) {
        const bet5List = Array.from(userBetNumbers)
          .map(b => String(b).trim())
          .filter(b => b.length === 5);
        if (['Đặc biệt', 'Giải Nhất', 'Giải Nhì', 'Giải Ba'].includes(label)) {
          return bet5List.includes(cleanWin.padStart(5, '0').slice(-5));
        }
        if (label === 'Giải Tư' || label === 'Giải Năm') {
          const w4 = cleanWin.padStart(4, '0').slice(-4);
          return bet5List.some(b => b.slice(-4) === w4);
        }
        if (label === 'Giải Sáu') {
          const w3 = cleanWin.padStart(3, '0').slice(-3);
          return bet5List.some(b => b.slice(-3) === w3);
        }
        if (label === 'Giải Bảy') {
          const w2 = cleanWin.padStart(2, '0').slice(-2);
          return bet5List.some(b => b.slice(-2) === w2);
        }
        return false;
      }
      if (label !== 'Đặc biệt' && label !== 'Giải Nhất') return false;
      if (pType.includes('4 số') || pType.includes('4 so')) {
        return cleanWin.length >= 5 && (userBetNumbers.has(cleanWin.slice(-4)) || userBetNumbers.has(cleanWin.slice(0, 4)));
      }
      if (pType.includes('3 số') || pType.includes('3 so')) {
        return cleanWin.length >= 5 && (userBetNumbers.has(cleanWin.slice(-3)) || userBetNumbers.has(cleanWin.slice(0, 3)));
      }
      return cleanWin.length >= 5 && (userBetNumbers.has(cleanWin.slice(-2)) || userBetNumbers.has(cleanWin.slice(0, 2)));
    }

    // 4. Các game khác (Vietlott, Keno, Điện toán)
    if (userBetNumbers.has(cleanWin)) return true;
    if (userBetNumbers.has(cleanWin.padStart(2, '0'))) return true;
    return false;
  }, [isWinning, ticket?.gameType, ticket?.playType, ticket?.region, ticket?.items, ticket?.numbers, userBetNumbers, winningXienNumbers, winningNumbersList]);

  const isMatchNumber = (winNum: string, rowLabel?: string) => {
    return isResultNumberHit(winNum, rowLabel);
  };

  const getPrizeRows = (numbers: string[], gameType?: string, provinceOrRegion?: string) => {
    if (!numbers || numbers.length === 0) return [];

    const provStr = (provinceOrRegion || '').toLowerCase();
    const gType = (gameType || '').toLowerCase();
    const isMB =
      numbers.length >= 27 ||
      gType.includes('mb') ||
      gType.includes('bac') ||
      ['loto_235', 'loto_cap', 'bao_loto_2', 'truot_loto'].includes(gType) ||
      provStr.includes('bắc') ||
      provStr.includes('bac') ||
      provStr.includes('hà nội') ||
      provStr === 'mb';

    if (isMB && numbers.length >= 27) {
      return [
        { label: 'Đặc biệt', isSpecial: true, numbers: [numbers[0]] },
        { label: 'Giải Nhất', isSpecial: false, numbers: [numbers[1]] },
        { label: 'Giải Nhì', isSpecial: false, numbers: numbers.slice(2, 4) },
        { label: 'Giải Ba', isSpecial: false, numbers: numbers.slice(4, 10) },
        { label: 'Giải Tư', isSpecial: false, numbers: numbers.slice(10, 14) },
        { label: 'Giải Năm', isSpecial: false, numbers: numbers.slice(14, 20) },
        { label: 'Giải Sáu', isSpecial: false, numbers: numbers.slice(20, 23) },
        { label: 'Giải Bảy', isSpecial: false, numbers: numbers.slice(23, 27) },
      ];
    }

    if (numbers.length >= 18) {
      return [
        { label: 'Đặc biệt', isSpecial: true, numbers: [numbers[0]] },
        { label: 'Giải Nhất', isSpecial: false, numbers: [numbers[1]] },
        { label: 'Giải Nhì', isSpecial: false, numbers: [numbers[2]] },
        { label: 'Giải Ba', isSpecial: false, numbers: numbers.slice(3, 5) },
        { label: 'Giải Tư', isSpecial: false, numbers: numbers.slice(5, 12) },
        { label: 'Giải Năm', isSpecial: false, numbers: [numbers[12]] },
        { label: 'Giải Sáu', isSpecial: false, numbers: numbers.slice(13, 16) },
        { label: 'Giải Bảy', isSpecial: false, numbers: [numbers[16]] },
        { label: 'Giải Tám', isSpecial: false, numbers: [numbers[17]] },
      ];
    }

    return [
      { label: 'Đặc biệt', isSpecial: true, numbers: [numbers[0]] },
      { label: 'Các giải khác', isSpecial: false, numbers: numbers.slice(1) }
    ];
  };

  const getDrawDateTimeStr = () => {
    const targetDraw = ticket?.draw || drawInfo;
    const drawDateObj = targetDraw?.drawTime || targetDraw?.closeTime;
    if (drawDateObj) {
      const dt = new Date(drawDateObj);
      const vnDate = dt.toLocaleDateString('en-GB', { timeZone: 'Asia/Ho_Chi_Minh' });
      const vnTime = dt.toLocaleTimeString('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false, hour: '2-digit', minute: '2-digit' });
      return `${vnTime} - ${vnDate}`;
    }
    if (ticket?.drawDate) {
      const cleaned = String(ticket.drawDate)
        .replace(/^Kỳ\s*#*\d+\s*[-–]\s*/i, '')
        .replace(/#+/g, '#')
        .trim();
      return ticket.drawTime ? `${ticket.drawTime} - ${cleaned}` : cleaned;
    }
    const dt = new Date(ticket?.createdAt || Date.now());
    const vnDate = dt.toLocaleDateString('en-GB', { timeZone: 'Asia/Ho_Chi_Minh' });
    const vnTime = dt.toLocaleTimeString('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false, hour: '2-digit', minute: '2-digit' });
    return `${vnTime} - ${vnDate}`;
  };

  const renderHeader = () => (
    <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) }]}>
      <TouchableOpacity style={styles.headerBtn} onPress={() => navigation.goBack()}>
        <ChevronLeft size={24} color={COLORS.textDark} />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>
        Đơn {ticket?.orderId || (orderId ? (String(orderId).startsWith('#') ? orderId : `#${orderId}`) : '')}
      </Text>
      <View style={styles.headerBtn} />
    </View>
  );

  if (loading) {
    return (
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor="#FFF" />
        {renderHeader()}
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      </View>
    );
  }

  if (!ticket) {
    return (
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor="#FFF" />
        {renderHeader()}
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
          <Text style={{ fontSize: 16, color: COLORS.textDark, marginBottom: 16, fontWeight: '600' }}>
            Không tìm thấy thông tin đơn vé
          </Text>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <TouchableOpacity
              style={{ paddingHorizontal: 16, paddingVertical: 10, backgroundColor: '#E2E8F0', borderRadius: 8 }}
              onPress={() => navigation.goBack()}
            >
              <Text style={{ color: '#1E293B', fontWeight: 'bold' }}>Quay lại</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={{ paddingHorizontal: 16, paddingVertical: 10, backgroundColor: COLORS.primary, borderRadius: 8 }}
              onPress={() => (navigation as any).navigate('MainTabs', { screen: 'History' })}
            >
              <Text style={{ color: '#FFF', fontWeight: 'bold' }}>Xem Lịch sử vé</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFF" />
      {renderHeader()}

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />
        }
      >
        <View style={[styles.card, isWinning && styles.cardWinning]}>
          <View style={styles.cardHeader}>
            <Text style={[styles.logoText, isWinning && { color: '#E11D48' }]}>{ticketTypeStr}</Text>
            <Text style={[styles.statusText, isWinning && { color: '#E11D48' }]}>{statusStr}</Text>
          </View>

          <View style={styles.dashedDivider} />

          {(() => {
            const isMax3dGame = ticket?.gameType?.toLowerCase().includes('max_3d') || ticket?.gameType === 'max_3d' || ticket?.gameType === 'max_3d_pro';
            const isSplitPlayType = ticket?.playType === 'Max3D+' ||
              ticket?.playType === 'Max3D Pro' ||
              ticket?.playType?.includes('+') ||
              ticket?.playType?.toLowerCase().includes('pro');

            return ticket?.items && ticket.items.length > 0 ? (
              <>
                {ticket.items.slice(0, 10).map((item: any, idx: number) => {
                  const isItemWinning = checkItemIsWinning(item, idx);
                  const itemNumbers = Array.isArray(item.numbers)
                    ? item.numbers.flatMap((n: any) => String(n).trim().split(/\s+/)).filter(Boolean)
                    : [];
                  const shouldSplitRow = isMax3dGame && (isSplitPlayType || itemNumbers.length === 6 || itemNumbers.length === 2);
                  return (
                    <View
                      key={idx}
                      style={[
                        styles.ticketRow,
                        isItemWinning && {
                          backgroundColor: '#FFF1F2',
                          borderRadius: 8,
                          paddingHorizontal: 8,
                          paddingVertical: 6,
                          marginHorizontal: -8,
                          marginVertical: 2,
                        }
                      ]}
                    >
                      <Text style={[styles.ticketLabel, isItemWinning && { color: '#E11D48' }]}>
                        {item.id || String.fromCharCode(65 + idx)}
                      </Text>
                      <View style={styles.ticketNumbers}>
                        {(() => {
                          const gLower = (ticket?.gameType || '').toLowerCase();
                          const pLower = (item?.playType || ticket?.playType || '').toLowerCase();
                          const isDt123 = gLower === 'dientoan_123' || gLower === 'dientoan123' || pLower.includes('1-2-3') || pLower.includes('1*2*3');
                          if (isDt123) {
                            return renderDt123Formatted(itemNumbers);
                          }
                          const isMax4d = gLower.includes('max_4d') || gLower.includes('max4d');
                          const isMax3d = gLower.includes('max_3d') || gLower.includes('max3d');
                          const isThanTai4 = (gLower === 'than_tai_4' || gLower === 'than_tai');
                          return itemNumbers.slice(0, 10).map((n: string, i: number) => {
                            const isWinNum = isMax4d ? isMax4dDigitMatch(item, i) : isMax3d ? isMax3dDigitMatch(item, i) : isThanTai4 ? isThanTai4DigitMatch(item, i) : isLodeBetNumberMatch(n, item);
                            const showDivider = shouldSplitRow && ((itemNumbers.length === 6 && i === 3) || (itemNumbers.length === 2 && i === 1));
                            return (
                              <React.Fragment key={i}>
                                {showDivider && (
                                  <View style={styles.ticketTextDivider} />
                                )}
                                <Text
                                  style={[
                                    styles.ticketNumText,
                                    isWinNum && { color: '#E51F27', fontWeight: 'bold' }
                                  ]}
                                >
                                  {n}
                                </Text>
                              </React.Fragment>
                            );
                          });
                        })()}
                        {item.specialNumbers && item.specialNumbers.map((sNum: string, sIdx: number) => (
                          <View
                            key={`sp-${sIdx}`}
                            style={styles.specialBallDetail}
                          >
                            <Text style={styles.specialBallDetailText}>
                              {sNum}
                            </Text>
                          </View>
                        ))}
                        {isItemWinning && (
                          <View style={{ backgroundColor: '#FFE4E6', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, alignSelf: 'center', marginLeft: 4 }}>
                            <Text style={{ color: '#E11D48', fontSize: 12, fontWeight: 'bold' }}>
                              (Trúng)
                            </Text>
                          </View>
                        )}
                        {itemNumbers.length > 10 && (
                          <TouchableOpacity onPress={() => {
                            setSelectedNumbers(itemNumbers);
                            setSelectedNumbersItem(item);
                            setAllNumbersModalVisible(true);
                          }}>
                            <Text style={[styles.ticketNumText, { color: '#0084FA', fontWeight: 'bold' }]}>+{itemNumbers.length - 10} Xem thêm</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                      <Text style={[styles.ticketPrice, isItemWinning && { color: '#E11D48', fontWeight: 'bold' }]}>
                        {item.cost ? item.cost.toLocaleString('vi-VN') + 'đ' : ''}
                      </Text>
                    </View>
                  );
                })}
                {ticket.items.length > 10 && (
                  <TouchableOpacity onPress={() => setAllItemsModalVisible(true)} style={{ padding: 12, alignItems: 'center' }}>
                    <Text style={{ color: '#0084FA', fontWeight: 'bold' }}>Xem thêm {ticket.items.length - 10} dãy số khác...</Text>
                  </TouchableOpacity>
                )}
              </>
            ) : (
              (() => {
                const singleNumbers = Array.isArray(ticket?.numbers)
                  ? ticket.numbers.flatMap((n: any) => String(n).trim().split(/\s+/)).filter(Boolean)
                  : [];
                const shouldSplitSingle = isMax3dGame && (isSplitPlayType || singleNumbers.length === 6 || singleNumbers.length === 2);
                return (
                  <View
                    style={[
                      styles.ticketRow,
                      isWinning && {
                        backgroundColor: '#FFF1F2',
                        borderRadius: 8,
                        paddingHorizontal: 8,
                        paddingVertical: 6,
                        marginHorizontal: -8,
                        marginVertical: 2,
                      }
                    ]}
                  >
                    <Text style={[styles.ticketLabel, isWinning && { color: '#E11D48' }]}>A</Text>
                    <View style={styles.ticketNumbers}>
                      {(() => {
                        const gLower = (ticket?.gameType || '').toLowerCase();
                        const pLower = (ticket?.playType || '').toLowerCase();
                        const isDt123 = gLower === 'dientoan_123' || gLower === 'dientoan123' || pLower.includes('1-2-3') || pLower.includes('1*2*3');
                        if (isDt123) {
                          return renderDt123Formatted(singleNumbers);
                        }
                        const isMax4d = gLower.includes('max_4d') || gLower.includes('max4d');
                        const isMax3d = gLower.includes('max_3d') || gLower.includes('max3d');
                        const isThanTai4 = (gLower === 'than_tai_4' || gLower === 'than_tai');
                        return singleNumbers.slice(0, 10).map((n: string, i: number) => {
                          const isWinNum = isMax4d
                            ? isMax4dDigitMatch({ numbers: singleNumbers }, i)
                            : isMax3d
                              ? isMax3dDigitMatch({ numbers: singleNumbers }, i)
                              : isThanTai4
                                ? isThanTai4DigitMatch({ numbers: singleNumbers }, i)
                                : isLodeBetNumberMatch(n);
                          const showDivider = shouldSplitSingle && ((singleNumbers.length === 6 && i === 3) || (singleNumbers.length === 2 && i === 1));
                          return (
                            <React.Fragment key={i}>
                              {showDivider && (
                                <View style={styles.ticketTextDivider} />
                              )}
                              <Text
                                style={[
                                  styles.ticketNumText,
                                  isWinNum && { color: '#E51F27', fontWeight: 'bold' }
                                ]}
                              >
                                {n}
                              </Text>
                            </React.Fragment>
                          );
                        });
                      })()}
                      {ticket?.specialNumbers && ticket.specialNumbers.map((sNum: string, sIdx: number) => (
                        <View key={`sp-${sIdx}`} style={styles.specialBallDetail}>
                          <Text style={styles.specialBallDetailText}>{sNum}</Text>
                        </View>
                      ))}
                      {isWinning && (
                        <View style={{ backgroundColor: '#FFE4E6', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, alignSelf: 'center', marginLeft: 4 }}>
                          <Text style={{ color: '#E11D48', fontSize: 12, fontWeight: 'bold' }}>
                            (Trúng)
                          </Text>
                        </View>
                      )}
                      {singleNumbers.length > 10 && (
                        <TouchableOpacity onPress={() => {
                          setSelectedNumbers(singleNumbers);
                          setSelectedNumbersItem(null);
                          setAllNumbersModalVisible(true);
                        }}>
                          <Text style={[styles.ticketNumText, { color: '#0084FA', fontWeight: 'bold' }]}>+{singleNumbers.length - 10} Xem thêm</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                    <Text style={[styles.ticketPrice, isWinning && { color: '#E11D48', fontWeight: 'bold' }]}>{formattedPrice}</Text>
                  </View>
                );
              })()
            );
          })()}

        <View style={styles.timeRow}>
          <Text style={styles.timeText}>{timeStr}</Text>
        </View>

        {(ticket?.balanceBefore != null && ticket?.balanceAfter != null) && (
          <>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Số dư trước cược</Text>
              <Text style={styles.infoValue}>{ticket.balanceBefore.toLocaleString('vi-VN')}đ</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Số dư sau cược</Text>
              <Text style={styles.infoValue}>{ticket.balanceAfter.toLocaleString('vi-VN')}đ</Text>
            </View>
          </>
        )}

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Kỳ QSMT</Text>
          {(() => {
            const pureDate = typeof ticket?.drawDate === 'string'
              ? ticket.drawDate.replace(/^Kỳ\s*#*\d+\s*[-–]\s*/i, '').replace(/\s*\(#*\d+\)/g, '').trim()
              : '';

            const rawCode =
              drawInfo?.drawCode ||
              ticket?.drawCode ||
              ticket?.draw?.drawCode ||
              (ticket?.drawId && ticket?.drawId !== ticket?.drawDate && !ticket.drawId.match(/^[0-9a-f]{24}$/i) && !ticket.drawId.includes('/') ? ticket.drawId : '') ||
              (typeof ticket?.drawDate === 'string' ? ticket.drawDate.match(/#(\d+)/)?.[1] : '');

            let cleanCodeNum = rawCode ? String(rawCode).replace(/^#+/, '').trim() : '';

            // Bảo vệ: Nếu cleanCodeNum trùng với ngày của pureDate (ví dụ ngày 20 bị bắt nhầm thành kỳ #20)
            const dayOfDate = pureDate.split(/[\/\-\s]/)[0];
            if (cleanCodeNum && cleanCodeNum === dayOfDate && (isLode || isKienThiet || cleanCodeNum.length <= 2)) {
              cleanCodeNum = (drawInfo?.drawCode && drawInfo.drawCode !== cleanCodeNum) ? String(drawInfo.drawCode).replace(/^#+/, '').trim() : '';
            }

            const drawCodeStr = cleanCodeNum ? `#${cleanCodeNum}` : '';

            let displayStr = '';
            if (pureDate && drawCodeStr) {
              displayStr = `${pureDate} (${drawCodeStr})`;
            } else if (pureDate) {
              displayStr = pureDate;
            } else if (drawCodeStr) {
              displayStr = drawCodeStr;
            } else {
              displayStr = (!ticket?.drawId || ticket?.drawId.match(/^[0-9a-f]{24}$/i)) ? 'Đang cập nhật' : ticket.drawId;
            }
            displayStr = displayStr.replace(/#+/g, '#');

            return (
              <Text style={styles.infoValue}>
                {displayStr}
              </Text>
            );
          })()}
        </View>

        {ticket?.playType ? (
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Cách chơi:</Text>
            <Text style={styles.infoValueBold}>{ticket.playType}{ticket.provinceName ? ` (${ticket.provinceName})` : ''}</Text>
          </View>
        ) : null}

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Thanh toán:</Text>
          <Text style={styles.infoValueBold}>{formattedPrice}</Text>
        </View>

        <View style={styles.dashedDivider} />

        <View style={styles.infoRow}>
          <Text style={[styles.infoLabel, isWinning && { color: '#E11D48', fontWeight: 'bold' }]}>Trúng thưởng:</Text>
          <View style={styles.prizeRow}>
            <Trophy size={16} color={isWinning ? '#E11D48' : '#FF5C00'} />
            <Text style={[styles.prizeText, isWinning && { color: '#E11D48', fontWeight: 'bold' }]}>{prizeAmount}</Text>
          </View>
        </View>

        <View style={styles.dashedDivider} />

        {/* Khối hiển thị Kết quả kỳ quay + Ngày giờ kỳ quay */}
        <View style={styles.resultSection}>
          <View style={styles.resultSectionHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Trophy size={18} color="#0A3B7C" />
              <Text style={styles.resultSectionTitle}>
                {isLode || isKienThiet ? 'Kết quả mở thưởng:' : 'Kết quả kỳ quay:'}{' '}
                <Text style={{ color: COLORS.primary }}>
                  {(() => {
                    const raw =
                      drawInfo?.drawCode ||
                      ticket?.drawCode ||
                      ticket?.draw?.drawCode ||
                      (ticket?.drawId && !ticket.drawId.match(/^[0-9a-f]{24}$/i) && !ticket.drawId.includes('/') ? ticket.drawId : '') ||
                      (typeof ticket?.drawDate === 'string' ? ticket.drawDate.match(/#(\d+)/)?.[1] : '');
                    let clean = raw ? String(raw).replace(/^#+/, '').trim() : '';
                    const dayOfDate = (typeof ticket?.drawDate === 'string' ? ticket.drawDate : '').replace(/^Kỳ\s*#*\d+\s*[-–]\s*/i, '').trim().split(/[\/\-\s]/)[0];
                    if (clean && clean === dayOfDate && (isLode || isKienThiet || clean.length <= 2)) {
                      clean = (drawInfo?.drawCode && drawInfo.drawCode !== clean) ? String(drawInfo.drawCode).replace(/^#+/, '').trim() : '';
                    }
                    if (isLode || isKienThiet) {
                      const prov = ticket?.provinceName || drawInfo?.province?.name;
                      return prov && clean ? `${prov} (#${clean})` : (clean ? `#${clean}` : (prov || getDrawDateTimeStr()));
                    }
                    return clean ? `#${clean}` : (drawInfo?.drawCode || 'Đang cập nhật');
                  })()}
                </Text>
              </Text>
            </View>
          </View>

          <View style={styles.resultMetaRow}>
            <Text style={styles.resultMetaText}>
              ⏰ Ngày giờ quay: <Text style={{ fontWeight: '600', color: COLORS.textDark }}>{getDrawDateTimeStr()}</Text>
            </Text>
            {(ticket?.provinceName || drawInfo?.province?.name) ? (
              <Text style={[styles.resultMetaText, { marginTop: 4 }]}>
                📍 Đài mở thưởng: <Text style={{ fontWeight: '600', color: COLORS.textDark }}>{ticket?.provinceName || drawInfo?.province?.name}</Text>
              </Text>
            ) : null}
          </View>

          {winningNumbersList.length > 0 ? (
            <View style={styles.resultNumbersContainer}>
              {(isLode || isKienThiet || ['loto_235', 'loto_cap', 'bao_loto_2', 'truot_loto'].includes(ticket?.gameType)) && winningNumbersList.length >= 8 ? (
                <View style={styles.prizeTableContainer}>
                  {getPrizeRows(
                    winningNumbersList,
                    ticket?.gameType,
                    ticket?.provinceName || drawInfo?.province?.name || drawInfo?.game?.code
                  ).map((row, rIdx, arr) => {
                    const isSpecialRow = row.isSpecial;
                    return (
                      <View
                        key={rIdx}
                        style={[
                          styles.prizeTableRow,
                          isSpecialRow && styles.prizeTableRowSpecial,
                          rIdx === arr.length - 1 && { borderBottomWidth: 0 }
                        ]}
                      >
                        <View style={[styles.prizeLabelCol, isSpecialRow && styles.prizeLabelColSpecial]}>
                          <Text style={[styles.prizeLabelText, isSpecialRow && styles.prizeLabelTextSpecial]}>
                            {row.label}
                          </Text>
                        </View>
                        <View style={styles.prizeNumbersCol}>
                          {row.numbers.map((num, nIdx) => {
                            const isMatch = isResultNumberHit(num, row.label);
                            return (
                              <View
                                key={nIdx}
                                style={[
                                  styles.winningTag,
                                  isSpecialRow && styles.winningTagSpecial,
                                  isMatch && styles.winningTagMatch
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.winningTagText,
                                    isSpecialRow && styles.winningTagTextSpecial,
                                    isMatch && styles.winningTagTextMatch
                                  ]}
                                >
                                  {num}
                                </Text>
                                {isMatch && (
                                  <View style={styles.matchBadge}>
                                    <Text style={styles.matchBadgeText}>Trúng</Text>
                                  </View>
                                )}
                              </View>
                            );
                          })}
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : (
                <View style={styles.winningGrid}>
                  {winningNumbersList.map((num: string, idx: number) => {
                    const isMatch = isResultNumberHit(num, undefined, idx);
                    const isLottoGame = ticket?.gameType === 'lotto_535' || ticket?.gameType === 'lotto_570';
                    const isPowerGame = (ticket?.gameType || '').toLowerCase().includes('power') || (ticket?.gameType || '').toLowerCase().includes('655');
                    const isSpecialNumber = (isLottoGame && idx === 5) || (isPowerGame && idx === 6);
                    return (
                      <View
                        key={idx}
                        style={[
                          styles.winningTag,
                          isMatch && styles.winningTagMatch,
                          isSpecialNumber && { borderColor: '#E11D48', borderWidth: 2, backgroundColor: '#FFF1F2' }
                        ]}
                      >
                        <Text style={[styles.winningTagText, isMatch && styles.winningTagTextMatch, isSpecialNumber && { color: '#E11D48', fontWeight: 'bold' }]}>
                          {num}
                        </Text>
                        {isSpecialNumber && (
                          <View style={{ position: 'absolute', top: -8, right: -4, backgroundColor: '#E11D48', borderRadius: 6, paddingHorizontal: 4, paddingVertical: 1 }}>
                            <Text style={{ color: '#fff', fontSize: 9, fontWeight: 'bold' }}>ĐB</Text>
                          </View>
                        )}
                        {isMatch && !isSpecialNumber && (
                          <View style={styles.matchBadge}>
                            <Text style={styles.matchBadgeText}>Trúng</Text>
                          </View>
                        )}
                        {isMatch && isSpecialNumber && (
                          <View style={[styles.matchBadge, { backgroundColor: '#E11D48' }]}>
                            <Text style={styles.matchBadgeText}>Trúng</Text>
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          ) : (
            <View style={styles.waitingResultBox}>
              <Text style={styles.waitingResultText}>
                {ticket?.status === 'completed' || isWinning
                  ? 'Đang đồng bộ kết quả chi tiết của kỳ quay...'
                  : 'Kỳ quay chưa diễn ra. Kết quả sẽ tự động hiển thị sau khi mở thưởng.'}
              </Text>
            </View>
          )}
        </View>

        {/* Hình ảnh vé thực tế: CHỈ HIỂN THỊ KHI ADMIN CÓ UPLOAD ẢNH THẬT */}
        {hasRealImage && imageUrl && (
          <>
            <View style={styles.dashedDivider} />
            <View style={styles.ticketImageContainer}>
              <Text style={styles.ticketImageLabel}>Hình ảnh vé thực tế:</Text>
              <TouchableOpacity style={{ width: '100%' }} onPress={() => setImageViewerVisible(true)}>
                <Image
                  source={imageUrl}
                  style={styles.mockTicketImage}
                  resizeMode="cover"
                />
              </TouchableOpacity>
            </View>
          </>
        )}
    </View>
      </ScrollView >

    {/* Modal xem ảnh phóng to: chỉ khi có ảnh thực tế */ }
  {
    hasRealImage && imageUrl && (
      <Modal visible={imageViewerVisible} transparent={true} animationType="fade" onRequestClose={() => setImageViewerVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', alignItems: 'center' }}>
          <TouchableOpacity style={{ position: 'absolute', top: Math.max(insets.top, 20), right: 20, zIndex: 10 }} onPress={() => setImageViewerVisible(false)}>
            <Text style={{ color: 'white', fontSize: 18, fontWeight: 'bold', padding: 10 }}>ĐÓNG</Text>
          </TouchableOpacity>
          <Image source={imageUrl} style={{ width: '95%', height: '80%' }} resizeMode="contain" />
        </View>
      </Modal>
    )
  }

  {/* Items Modal */ }
  <Modal visible={allItemsModalVisible} transparent animationType="slide">
    <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
      <View style={{ backgroundColor: '#FFF', borderTopLeftRadius: 16, borderTopRightRadius: 16, height: '80%', padding: 16 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <Text style={{ fontSize: 18, fontWeight: 'bold', color: '#0F2942' }}>Tất cả {ticket?.items?.length} dãy số</Text>
          <TouchableOpacity onPress={() => setAllItemsModalVisible(false)}>
            <X size={24} color="#0F2942" />
          </TouchableOpacity>
        </View>
        <FlatList
          data={ticket?.items || []}
          keyExtractor={(it, idx) => (it.id || idx).toString()}
          renderItem={({ item, index }) => {
            const isItemWinning = checkItemIsWinning(item, index);
            const itemNumbers = Array.isArray(item.numbers)
              ? item.numbers.flatMap((n: any) => String(n).trim().split(/\s+/)).filter(Boolean)
              : [];
            return (
              <View
                style={[
                  { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F0F0F0' },
                  isItemWinning && {
                    backgroundColor: '#FFF1F2',
                    borderRadius: 8,
                    paddingHorizontal: 10,
                    marginVertical: 4,
                  }
                ]}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={{ color: isItemWinning ? '#E11D48' : '#7F8E9C', fontWeight: 'bold' }}>
                      Dãy {item.id || String.fromCharCode(65 + index)}
                    </Text>
                    {isItemWinning && (
                      <View style={{ backgroundColor: '#FFE4E6', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                        <Text style={{ color: '#E11D48', fontSize: 11, fontWeight: 'bold' }}>(Trúng)</Text>
                      </View>
                    )}
                  </View>
                  <Text style={{ color: isItemWinning ? '#E11D48' : '#7F8E9C', fontWeight: 'bold' }}>
                    Cược: {item.cost?.toLocaleString('vi-VN')}đ
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  {(() => {
                    const gLower = (ticket?.gameType || '').toLowerCase();
                    const pLower = (item?.playType || ticket?.playType || '').toLowerCase();
                    const isDt123 = gLower === 'dientoan_123' || gLower === 'dientoan123' || pLower.includes('1-2-3') || pLower.includes('1*2*3');
                    if (isDt123) {
                      return renderDt123Formatted(itemNumbers, 16);
                    }
                    const isMax4d = gLower.includes('max_4d') || gLower.includes('max4d');
                    const isMax3d = gLower.includes('max_3d') || gLower.includes('max3d');
                    const isThanTai4 = (gLower === 'than_tai_4' || gLower === 'than_tai');
                    const isMax3dGame = ticket?.gameType?.toLowerCase().includes('max_3d') || ticket?.gameType === 'max_3d' || ticket?.gameType === 'max_3d_pro';
                    const isSplitPlayType = ticket?.playType === 'Max3D+' ||
                      ticket?.playType === 'Max3D Pro' ||
                      ticket?.playType?.includes('+') ||
                      ticket?.playType?.toLowerCase().includes('pro');
                    const shouldSplitRow = isMax3dGame && (isSplitPlayType || itemNumbers.length === 6 || itemNumbers.length === 2);
                    return itemNumbers.map((n: string, i: number) => {
                      const isWinNum = isMax4d ? isMax4dDigitMatch(item, i) : isMax3d ? isMax3dDigitMatch(item, i) : isThanTai4 ? isThanTai4DigitMatch(item, i) : ((isLode || isKienThiet) ? isLodeBetNumberMatch(n, item) : isNumberMatch(n, item));
                      const showDivider = shouldSplitRow && ((itemNumbers.length === 6 && i === 3) || (itemNumbers.length === 2 && i === 1));
                      return (
                        <React.Fragment key={i}>
                          {showDivider && (
                            <View style={styles.ticketTextDivider} />
                          )}
                          <Text
                            style={{
                              fontSize: 16,
                              color: isWinNum ? '#E51F27' : '#0F2942',
                              fontWeight: isWinNum ? 'bold' : '500',
                            }}
                          >
                            {n}
                          </Text>
                        </React.Fragment>
                      );
                    });
                  })()}
                  {item.specialNumbers && item.specialNumbers.map((sNum: string, sIdx: number) => (
                    <View
                      key={`sp-${sIdx}`}
                      style={styles.specialBallDetail}
                    >
                      <Text style={styles.specialBallDetailText}>
                        {sNum}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            );
          }}
          initialNumToRender={20}
          maxToRenderPerBatch={50}
          windowSize={5}
        />
      </View>
    </View>
  </Modal>

  {/* Numbers Modal */ }
  <Modal visible={allNumbersModalVisible} transparent animationType="slide">
    <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
      <View style={{ backgroundColor: '#FFF', borderTopLeftRadius: 16, borderTopRightRadius: 16, height: '80%', padding: 16 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <Text style={{ fontSize: 18, fontWeight: 'bold', color: '#0F2942' }}>Tất cả {selectedNumbers.length} số</Text>
          <TouchableOpacity onPress={() => setAllNumbersModalVisible(false)}>
            <X size={24} color="#0F2942" />
          </TouchableOpacity>
        </View>
        <FlatList
          data={selectedNumbers}
          keyExtractor={(_, index) => index.toString()}
          renderItem={({ item, index }) => {
            const isWinningNumber = (isLode || isKienThiet)
              ? isLodeBetNumberMatch(item, selectedNumbersItem || undefined)
              : (isNumberMatch(item) || (ticket?.winningNumbers && ticket.winningNumbers.includes(item)));
            return (
              <View style={{
                paddingVertical: 12,
                paddingHorizontal: 12,
                borderBottomWidth: 1,
                borderBottomColor: '#F0F0F0',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: isWinningNumber ? '#F0FDF4' : 'transparent',
                borderRadius: isWinningNumber ? 6 : 0
              }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={{ width: 40, color: '#7F8E9C', fontWeight: 'bold' }}>#{index + 1}</Text>
                  <Text style={{ fontSize: 16, color: isWinningNumber ? '#16A34A' : '#0F2942', fontWeight: isWinningNumber ? 'bold' : '500' }}>
                    {item}
                  </Text>
                </View>
                {isWinningNumber && (
                  <View style={{ backgroundColor: '#DCFCE7', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4, borderWidth: 1, borderColor: '#86EFAC' }}>
                    <Text style={{ color: '#16A34A', fontSize: 12, fontWeight: 'bold' }}>Trúng</Text>
                  </View>
                )}
              </View>
            );
          }}
          initialNumToRender={20}
          maxToRenderPerBatch={50}
          windowSize={5}
        />
      </View>
    </View>
  </Modal>

    </View >
  );
}

const styles = StyleSheet.create({
  specialBallDetail: {
    backgroundColor: '#DC2626',
    borderWidth: 2,
    borderColor: '#FFD700',
    borderRadius: 12,
    minWidth: 24,
    height: 24,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 2,
    marginLeft: 6,
  },
  specialBallDetailText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: 'bold',
  },
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFF',
    paddingHorizontal: SPACING.md,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerBtn: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: TYPOGRAPHY.fontSize.lg,
    fontWeight: TYPOGRAPHY.fontWeight.bold,
    color: '#0A3B7C',
  },
  content: {
    padding: SPACING.md,
  },
  card: {
    backgroundColor: '#FFF',
    borderRadius: BORDER_RADIUS.md,
    padding: SPACING.lg,
    ...SHADOWS.light,
  },
  cardWinning: {
    backgroundColor: '#FFF1F2',
    borderColor: '#FECDD3',
    borderWidth: 1.5,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  logoText: {
    color: '#FF5C00',
    fontSize: 20,
    fontWeight: '900',
    fontStyle: 'italic',
  },
  statusText: {
    color: '#0A3B7C',
    fontWeight: 'bold',
    fontSize: 14,
  },
  dashedDivider: {
    height: 1,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderStyle: 'dashed',
    marginVertical: SPACING.md,
    borderRadius: 1,
  },
  ticketRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: SPACING.sm,
  },
  ticketLabel: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.gray600,
    marginRight: SPACING.md,
  },
  ticketNumbers: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
  ticketTextDivider: {
    width: 1.5,
    height: 18,
    backgroundColor: '#CBD5E1',
    borderRadius: 1,
    marginHorizontal: 2,
    alignSelf: 'center',
  },
  ticketNumText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#0A3B7C',
  },
  ticketPrice: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#0A3B7C',
  },
  timeRow: {
    alignItems: 'center',
    marginBottom: SPACING.lg,
  },
  timeText: {
    color: COLORS.gray500,
    fontSize: 12,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  infoLabel: {
    fontSize: 14,
    color: COLORS.gray600,
  },
  infoValue: {
    fontSize: 14,
    color: COLORS.gray600,
  },
  infoValueBold: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.textDark,
  },
  prizeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  prizeText: {
    color: '#FF5C00',
    fontSize: 16,
    fontWeight: 'bold',
  },
  ticketImageContainer: {
    marginTop: SPACING.md,
    alignItems: 'center',
  },
  ticketImageLabel: {
    fontSize: 14,
    color: COLORS.gray600,
    marginBottom: SPACING.md,
    alignSelf: 'flex-start',
    fontWeight: 'bold',
  },
  mockTicketImage: {
    width: '100%',
    height: 400,
    borderRadius: BORDER_RADIUS.md,
    backgroundColor: '#F1F5F9',
  },
  resultSection: {
    marginTop: SPACING.md,
    backgroundColor: '#F8FAFC',
    borderRadius: BORDER_RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  resultSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  resultSectionTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#0A3B7C',
  },
  resultMetaRow: {
    marginBottom: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  resultMetaText: {
    fontSize: 13,
    color: COLORS.gray600,
    lineHeight: 18,
  },
  resultNumbersContainer: {
    marginTop: 4,
  },
  prizeTableContainer: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    overflow: 'hidden',
    marginTop: 4,
  },
  prizeTableRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    minHeight: 46,
  },
  prizeTableRowSpecial: {
    backgroundColor: '#FFF5F5',
  },
  prizeLabelCol: {
    width: 86,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRightWidth: 1,
    borderRightColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
  },
  prizeLabelColSpecial: {
    backgroundColor: '#FEE2E2',
    borderRightColor: '#FECACA',
  },
  prizeLabelText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
    textAlign: 'center',
  },
  prizeLabelTextSpecial: {
    color: '#DC2626',
    fontWeight: '800',
    fontSize: 13,
  },
  prizeNumbersCol: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 8,
    gap: 6,
  },
  winningTagSpecial: {
    borderColor: '#FCA5A5',
    backgroundColor: '#FEF2F2',
  },
  winningTagTextSpecial: {
    color: '#DC2626',
    fontWeight: '900',
    fontSize: 17,
    letterSpacing: 2,
  },
  specialPrizeBox: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1.5,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    marginBottom: 10,
  },
  specialPrizeLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#DC2626',
    letterSpacing: 1,
    marginBottom: 4,
  },
  specialPrizeNum: {
    fontSize: 22,
    fontWeight: '900',
    color: '#DC2626',
    letterSpacing: 3,
  },
  subPrizesTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.gray600,
    marginBottom: 8,
  },
  winningGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  winningTag: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  winningTagMatch: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
    borderWidth: 1.5,
  },
  winningTagText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textDark,
  },
  winningTagTextMatch: {
    color: '#047857',
    fontWeight: '800',
  },
  matchBadge: {
    backgroundColor: '#10B981',
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
    marginTop: 2,
  },
  matchBadgeText: {
    fontSize: 9,
    color: '#FFF',
    fontWeight: 'bold',
  },
  waitingResultBox: {
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waitingResultText: {
    fontSize: 13,
    color: COLORS.gray500,
    fontStyle: 'italic',
    textAlign: 'center',
  },
});
