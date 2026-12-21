import React, { useState } from 'react';
import { StyleSheet, Text, View, ScrollView, TouchableOpacity, Alert, Dimensions, ActivityIndicator, Modal, FlatList } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';
import { ArrowLeft, ChevronDown, ChevronUp, Info, Check, X } from 'lucide-react-native';
import { COLORS, TYPOGRAPHY, SHADOWS } from '../../theme/theme';
import { useAppStore } from '../../store/useAppStore';
import { getCutoffFromGames, getSecondCutoffFromGames } from '../../utils/scheduleUtils';
import api from '../../services/api';
import { Platform } from 'react-native';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

type PaymentMethod = 'wallet' | 'momo' | 'viettel' | 'qr';

export default function GamePaymentScreen({ route, navigation }: any) {
  const isCartCheckout = !!route.params?.isCartCheckout;
  const { gameId, gameName, playType, boards = [], drawIds, drawCodes, drawDates, drawDate } = route.params || {};
  const insets = useSafeAreaInsets();

  // App store states & actions
  const { user, fetchProfile, cart, checkout, games } = useAppStore();
  const vietlottCutoff = getCutoffFromGames(games, 'mega_645', 17, 20).formatted;
  const lotto535Cutoff1 = getCutoffFromGames(games, 'lotto_535', 12, 0).formatted;
  const lotto535Cutoff2 = getSecondCutoffFromGames(games, 'lotto_535', 20, 0).formatted;
  const mnCutoffText = getCutoffFromGames(games, 'MN', 16, 10).formatted;
  const mtCutoffText = getCutoffFromGames(games, 'MT', 17, 10).formatted;
  const mbCutoffText = getCutoffFromGames(games, 'MB', 18, 10).formatted;

  const cartOrderCount = cart.reduce((acc, item) => acc + (Array.isArray(item.drawIds) && item.drawIds.length > 0 ? item.drawIds.length : 1), 0);
  const cartTotal = cart.reduce((acc, item) => acc + (item.cost * (item.quantity || 1)), 0);
  const totalCost = isCartCheckout ? cartTotal : (route.params?.totalCost ?? route.params?.cost ?? 0);
  const displayGameName = isCartCheckout ? 'GIỎ HÀNG' : (gameName || '');
  const displayPlayType = isCartCheckout ? `${cartOrderCount} vé` : (playType || '');

  // Selected payment method
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod>('wallet');

  // Toggle collapsible cards
  const [isCustomerInfoExpanded, setIsCustomerInfoExpanded] = useState(true);
  const [isProductInfoExpanded, setIsProductInfoExpanded] = useState(true);
  const [allBoardsModalVisible, setAllBoardsModalVisible] = useState(false);

  // Loading state when placing ticket
  const [isLoading, setIsLoading] = useState(false);

  const handlePayment = async () => {
    if (selectedMethod !== 'wallet') {
      Alert.alert('Thông báo', 'Hiện tại hệ thống chỉ hỗ trợ thanh toán qua Tài khoản mua vé. Vui lòng chọn Tài khoản mua vé.');
      return;
    }

    if (!user || totalCost > (user.balance || 0)) {
      Alert.alert('Thất bại', 'Số dư không đủ! Vui lòng nạp thêm tiền.');
      return;
    }

    setIsLoading(true);

    try {
      if (isCartCheckout) {
        const res = await checkout();
        setIsLoading(false);
        if (res.success) {
          Toast.show({
            type: 'success',
            text1: 'Thành công',
            text2: res.message || 'Đặt vé thành công!',
          });
          navigation.reset({
            index: 0,
            routes: [{ name: 'MainTabs' }],
          });
        } else {
          Alert.alert('Thất bại', res.message || 'Có lỗi xảy ra, vui lòng thử lại.');
        }
        return;
      }

      const itemsPayload = boards.map((board: any) => ({
        id: board.id,
        numbers: board.isTC ? ['TC'] : (Array.isArray(board.numbers) ? board.numbers : [board.numbers]),
        specialNumbers: Array.isArray(board.specialNumbers) ? board.specialNumbers : (board.specialNumbers ? [board.specialNumbers] : undefined),
        cost: board.cost || 10000,
        baseCost: board.baseCost || board.unitAmount || board.multiplier || 10000,
        unitAmount: board.unitAmount || board.multiplier || 10000,
        multiplier: board.multiplier || board.unitAmount || 10000,
      }));

      // If drawIds is passed (Matrix/Keno games), create an order for each draw
      // If drawDate is passed (KienThiet games), just pass drawId as drawDate for now, or fetch active draw
      const targetDrawIds = Array.isArray(drawIds) && drawIds.length > 0 ? drawIds : [drawDate || 'DUMMY_DRAW_ID'];
      const cleanOrderPlayType = (targetDrawIds.length > 1 && typeof playType === 'string')
        ? (playType.replace(/\s*\(\d+\s*kỳ\)\s*$/i, '').trim() || playType)
        : playType;

      const ordersPayload = targetDrawIds.map((drawId: string, idx: number) => ({
        gameType: gameId,
        playType: cleanOrderPlayType,
        drawId: drawId,
        drawCode: (Array.isArray(drawCodes) && drawCodes[idx]) ? drawCodes[idx] : route.params?.drawCode,
        provinceName: route.params?.provinceName,
        drawDate: (Array.isArray(drawDates) && drawDates[idx]) ? drawDates[idx] : drawDate,
        items: itemsPayload
      }));

      await api.post('/orders/checkout', { orders: ordersPayload, clearCart: false });

      await fetchProfile();

      setIsLoading(false);
      Toast.show({
        type: 'success',
        text1: 'Thành công',
        text2: 'Đặt vé thành công!',
      });
      navigation.reset({
        index: 0,
        routes: [{ name: 'MainTabs' }],
      });
    } catch (error: any) {
      setIsLoading(false);
      Alert.alert('Thất bại', error.response?.data?.message || 'Có lỗi xảy ra, vui lòng thử lại.');
    }
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, {
        paddingTop: Platform.OS === 'android' ? insets.top : 0,
        height: 56 + (Platform.OS === 'android' ? insets.top : 0)
      }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <ArrowLeft size={24} color="#0F2942" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Thanh toán</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Nguồn thanh toán */}
        <Text style={styles.sectionHeading}>Nguồn thanh toán:</Text>

        {/* TÀI KHOẢN MUA VÉ */}
        <TouchableOpacity
          style={[styles.paymentSourceBox, selectedMethod === 'wallet' && styles.paymentSourceBoxSelected]}
          onPress={() => setSelectedMethod('wallet')}
        >
          <View style={styles.paymentSourceLeft}>
            <View style={styles.vtBadge}>
              <Text style={styles.vtBadgeText}>VT</Text>
            </View>
            <Text style={styles.paymentSourceTitle}>TÀI KHOẢN MUA VÉ:</Text>
          </View>
          <View style={styles.paymentSourceRight}>
            <Text style={styles.balanceText}>{(user?.balance || 0).toLocaleString('vi-VN')}đ</Text>
            <View style={[styles.radioButton, selectedMethod === 'wallet' && styles.radioButtonSelected]}>
              {selectedMethod === 'wallet' && <View style={styles.radioButtonInner} />}
            </View>
          </View>
        </TouchableOpacity>

        {/* Thông tin khách hàng */}
        <View style={styles.collapsibleHeader}>
          <Text style={styles.collapsibleTitle}>Thông tin khách hàng</Text>
          <TouchableOpacity onPress={() => setIsCustomerInfoExpanded(!isCustomerInfoExpanded)}>
            {isCustomerInfoExpanded ? (
              <ChevronUp size={20} color="#0F2942" />
            ) : (
              <ChevronDown size={20} color="#0F2942" />
            )}
          </TouchableOpacity>
        </View>

        {isCustomerInfoExpanded && (
          <View style={styles.customerInfoCard}>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{user?.name || 'Khách hàng'}</Text>
              <Text style={styles.infoValue}>{user?.phone || '0899955742'}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>CCCD:</Text>
              <Text style={styles.infoValue}>{user?.cccdNumber || '070200112465'}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Email:</Text>
              <Text style={styles.infoValue}>{user?.email || '--'}</Text>
            </View>
          </View>
        )}

        {/* Thông tin sản phẩm */}
        <View style={styles.collapsibleHeader}>
          <Text style={styles.collapsibleTitle}>Thông tin sản phẩm</Text>
          <TouchableOpacity onPress={() => setIsProductInfoExpanded(!isProductInfoExpanded)}>
            {isProductInfoExpanded ? (
              <ChevronUp size={20} color="#0F2942" />
            ) : (
              <ChevronDown size={20} color="#0F2942" />
            )}
          </TouchableOpacity>
        </View>

        {isProductInfoExpanded && (
          <View style={styles.productInfoCard}>
            <Text style={styles.productText}>
              {displayGameName}{displayPlayType ? ` - ${displayPlayType}` : ''}
            </Text>

            {/* Show board numbers breakdown */}
            <View style={styles.boardsBreakdown}>
              {isCartCheckout ? (
                <>
                  {cart.slice(0, 8).map((item: any, idx: number) => (
                    <View key={item.id || idx} style={[styles.boardDetailRow, { flexDirection: 'column', alignItems: 'flex-start', borderBottomWidth: idx < Math.min(cart.length, 8) - 1 ? 1 : 0, borderBottomColor: '#F0F0F0', paddingBottom: 8, marginBottom: 8 }]}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', width: '100%' }}>
                        <Text style={[styles.boardDetailId, { fontWeight: '700', color: '#0F2942' }]}>
                          #{idx + 1}. {item.gameName}
                        </Text>
                        <Text style={{ fontSize: 13, fontWeight: '700', color: COLORS.primary }}>
                          {(item.cost * (item.quantity || 1)).toLocaleString('vi-VN')}đ
                        </Text>
                      </View>
                      <Text style={{ fontSize: 12, color: '#666', marginTop: 2 }}>
                        Loại: {item.playType || item.subCategory || item.category || 'Cơ bản'} {item.provinceName ? `• ${item.provinceName}` : ''}
                      </Text>
                      <Text style={[styles.boardDetailNumbers, { marginTop: 4 }]}>
                        {Array.isArray(item.numbers) ? item.numbers.slice(0, 10).join(', ') : item.numbers}
                        {Array.isArray(item.numbers) && item.numbers.length > 10 ? ` (+${item.numbers.length - 10} số khác)` : ''}
                      </Text>
                    </View>
                  ))}
                  {cart.length > 8 && (
                    <View style={{ paddingVertical: 6, alignItems: 'center' }}>
                      <Text style={{ color: '#0084FA', fontWeight: 'bold', fontSize: 13, fontStyle: 'italic' }}>
                        + {cart.length - 8} vé khác trong giỏ hàng
                      </Text>
                    </View>
                  )}
                </>
              ) : (
                <>
                  {boards.slice(0, 10).map((board: any, idx: number) => (
                    <View key={board.id} style={styles.boardDetailRow}>
                      <Text style={styles.boardDetailId}>Dãy {board.id}:</Text>
                      {board.isTC ? (
                        <Text style={styles.boardDetailNumbers}>Tự chọn (TC)</Text>
                      ) : board.numbers && board.numbers.length > 10 ? (
                        <View style={{ flex: 1 }}>
                          <Text style={styles.boardDetailNumbers}>
                            {board.numbers.slice(0, 10).join(', ')}
                          </Text>
                          <TouchableOpacity
                            onPress={() => setAllBoardsModalVisible(true)}
                            style={{ marginTop: 2 }}
                          >
                            <Text style={{ color: '#0084FA', fontWeight: 'bold', fontSize: 12 }}>
                              +{board.numbers.length - 10} số khác (Xem thêm)
                            </Text>
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <Text style={styles.boardDetailNumbers}>
                          {(gameId === 'lotto_535' || gameId === 'lotto_570')
                            ? `${board.numbers.join(' ')} | ${board.specialNumbers ? board.specialNumbers.join(' ') : ''}`
                            : ((gameId === 'loto_235' && playType?.includes('Bao 2 số')) || (gameId === 'dientoan_636' && playType?.includes('Bao')))
                              ? `Danh sách bộ số: ${board.numbers.join(', ')}`
                              : ((gameId === 'dientoan_123' || playType?.includes('1-2-3') || playType?.includes('1*2*3')) && Array.isArray(board.numbers) && board.numbers.join('').replace(/\D/g, '').length === 6)
                                ? (() => {
                                    const d = board.numbers.join('').replace(/\D/g, '');
                                    return `${d[0]} - ${d.slice(1, 3)} - ${d.slice(3, 6)}`;
                                  })()
                                : ((gameId === 'max_3d' || gameId === 'max_3d_pro') && board.numbers.length === 6)
                                  ? `${board.numbers.slice(0, 3).join(' ')} | ${board.numbers.slice(3, 6).join(' ')}`
                                  : (Array.isArray(board.numbers) ? board.numbers.join(', ') : board.numbers)}
                        </Text>
                      )}
                    </View>
                  ))}
                  {boards.length > 10 && (
                    <TouchableOpacity onPress={() => setAllBoardsModalVisible(true)} style={{ marginTop: 8 }}>
                      <Text style={{ color: '#0084FA', fontWeight: 'bold', fontStyle: 'italic' }}>
                        + {boards.length - 10} dãy số khác (Xem thêm)
                      </Text>
                    </TouchableOpacity>
                  )}
                </>
              )}
            </View>
          </View>
        )}

        {/* Warning Note */}
        <View style={styles.warningContainer}>
          <Text style={styles.warningTitle}>Thời gian chốt vé tự động của ngày:</Text>
          <Text style={styles.warningText}>1. Vé số Vietlott và Điện toán thủ đô: trước {vietlottCutoff} ngày quay thưởng.</Text>
          <Text style={styles.warningText}>2. Sản phẩm Lotto 5/35 có 2 kỳ quay/ngày: trước {lotto535Cutoff1} và {lotto535Cutoff2} của kỳ quay thưởng.</Text>
          <Text style={styles.warningText}>3. Xổ số kiến thiết Miền Nam: trước {mnCutoffText} ngày quay thưởng.</Text>
          <Text style={styles.warningText}>4. Xổ số kiến thiết Miền Trung: trước {mtCutoffText} ngày quay thưởng.</Text>
          <Text style={styles.warningText}>5. Xổ số kiến thiết Miền Bắc: trước {mbCutoffText} ngày quay thưởng.</Text>
          <Text style={[styles.warningText, { marginTop: 8, fontStyle: 'italic', fontWeight: 'bold' }]}>CSKH chỉ tiếp nhận và xử lý các báo lỗi được gửi trong thời gian trên.</Text>
          <Text style={[styles.warningText, { marginTop: 4, color: '#E51F27', fontWeight: 'bold' }]}>⚠️ Sau thời gian trên, thông tin trên vé vật lý và ảnh vé trong lịch sử mua vé được xem là chính xác và là căn cứ duy nhất để xác định kết quả trúng thưởng.</Text>
        </View>
      </ScrollView>

      {/* Sticky Bottom Footer */}
      <View style={[styles.footerContainer, { paddingBottom: Math.max(16, insets.bottom) + 16 }]}>

        <View style={styles.footerActionRow}>
          <View style={styles.footerInfo}>
            <Text style={styles.footerLabel}>Tổng tiền:</Text>
            <View style={styles.totalAmountValRow}>
              <Text style={styles.footerValue}>{(totalCost || 0).toLocaleString('vi-VN')}đ</Text>
              <ChevronDown size={16} color="#FF3B30" style={{ marginLeft: 4 }} />
            </View>
          </View>

          <TouchableOpacity
            style={[styles.payBtn, isLoading && styles.payBtnDisabled]}
            onPress={handlePayment}
            disabled={isLoading}
          >
            {isLoading ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.payBtnText}>Đặt vé</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Boards Modal */}
      <Modal visible={allBoardsModalVisible} transparent animationType="slide">
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: '#FFF', borderTopLeftRadius: 16, borderTopRightRadius: 16, height: '80%', padding: 16 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <Text style={{ fontSize: 18, fontWeight: 'bold', color: '#0F2942' }}>Tất cả {boards.length} dãy số</Text>
              <TouchableOpacity onPress={() => setAllBoardsModalVisible(false)}>
                <X size={24} color="#0F2942" />
              </TouchableOpacity>
            </View>
            <FlatList
              data={boards}
              keyExtractor={(b, idx) => b.id || idx.toString()}
              renderItem={({ item: board, index }) => (
                <View style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F0F0F0' }}>
                  <Text style={{ color: '#7F8E9C', fontWeight: 'bold', marginBottom: 4 }}>Dãy {board.id}</Text>
                  <Text style={{ fontSize: 16, color: '#0F2942', fontWeight: '500' }}>
                    {board.isTC
                      ? 'Tự chọn (TC)'
                      : (gameId === 'lotto_535' || gameId === 'lotto_570')
                        ? `${board.numbers.join(' ')} | ${board.specialNumbers ? board.specialNumbers.join(' ') : ''}`
                        : ((gameId === 'loto_235' && playType.includes('Bao 2 số')) || (gameId === 'dientoan_636' && playType.includes('Bao')))
                          ? `Danh sách bộ số: ${board.numbers.join(', ')}`
                          : ((gameId === 'dientoan_123' || playType?.includes('1-2-3') || playType?.includes('1*2*3')) && Array.isArray(board.numbers) && board.numbers.join('').replace(/\D/g, '').length === 6)
                            ? (() => {
                                const d = board.numbers.join('').replace(/\D/g, '');
                                return `${d[0]} - ${d.slice(1, 3)} - ${d.slice(3, 6)}`;
                              })()
                            : ((gameId === 'max_3d' || gameId === 'max_3d_pro') && board.numbers.length === 6)
                              ? `${board.numbers.slice(0, 3).join(' ')} | ${board.numbers.slice(3, 6).join(' ')}`
                              : board.numbers.join(' ')}
                  </Text>
                </View>
              )}
              initialNumToRender={20}
              maxToRenderPerBatch={50}
              windowSize={5}
            />
          </View>
        </View>
      </Modal>

    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  header: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E9ECEF',
  },
  backBtn: {
    padding: 4,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#0F2942',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 160,
  },
  sectionHeading: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#0F2942',
    marginBottom: 12,
  },
  warningContainer: {
    marginTop: 20,
    padding: 12,
    backgroundColor: '#FFF3CD',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FFEEBA',
  },
  warningTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#856404',
    marginBottom: 6,
  },
  warningText: {
    fontSize: 12,
    color: '#856404',
    marginBottom: 2,
    lineHeight: 18,
  },
  paymentSourceBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E9ECEF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    marginBottom: 10,
    ...SHADOWS.light,
  },
  paymentSourceBoxSelected: {
    borderColor: '#E51F27',
    borderWidth: 1.5,
  },
  paymentSourceLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  vtBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFF9DB',
    borderWidth: 1,
    borderColor: '#FFD43B',
    justifyContent: 'center',
    alignItems: 'center',
  },
  vtBadgeText: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#E51F27',
  },
  paymentIconBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  paymentIconBadgeText: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  paymentSourceTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#0F2942',
  },
  paymentSourceRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  balanceText: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#2F9E44',
  },
  radioButton: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#D0D5DD',
    justifyContent: 'center',
    alignItems: 'center',
  },
  radioButtonSelected: {
    borderColor: '#E51F27',
  },
  radioButtonInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#E51F27',
  },
  collapsibleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    marginTop: 8,
  },
  collapsibleTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#0F2942',
  },
  customerInfoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: '#E9ECEF',
    ...SHADOWS.light,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  infoLabel: {
    fontSize: 13,
    color: '#7F8E9C',
  },
  infoValue: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#0F2942',
  },
  productInfoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E9ECEF',
    ...SHADOWS.light,
  },
  productText: {
    fontSize: 13,
    color: '#0F2942',
    fontWeight: 'bold',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F3F5',
    paddingBottom: 8,
    marginBottom: 8,
  },
  boardsBreakdown: {
    gap: 6,
  },
  boardDetailRow: {
    flexDirection: 'row',
  },
  boardDetailId: {
    width: 60,
    fontSize: 12,
    fontWeight: 'bold',
    color: '#7F8E9C',
  },
  boardDetailNumbers: {
    flex: 1,
    fontSize: 12,
    color: '#0F2942',
    fontWeight: 'bold',
  },
  footerContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    paddingTop: 12,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderTopColor: '#E9ECEF',
    ...SHADOWS.dark,
  },
  confirmEmailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#D0D5DD',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  checkboxChecked: {
    borderColor: '#0084FA',
    backgroundColor: '#0084FA',
  },
  confirmEmailText: {
    fontSize: 12,
    color: '#7F8E9C',
    flex: 1,
  },
  infoIconBtn: {
    padding: 2,
  },
  footerActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  footerInfo: {
    flex: 1,
  },
  footerLabel: {
    fontSize: 12,
    color: '#7F8E9C',
  },
  totalAmountValRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  footerValue: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FF3B30',
  },
  payBtn: {
    backgroundColor: '#0084FA',
    borderRadius: 22,
    height: 44,
    paddingHorizontal: 36,
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 120,
  },
  payBtnDisabled: {
    backgroundColor: '#B0D4FF',
  },
  payBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: 'bold',
  },
});
