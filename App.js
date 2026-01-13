import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  StyleSheet, Text, View, TextInput, TouchableOpacity, 
  FlatList, Modal, Alert, StatusBar, ActivityIndicator, Switch, 
  Image, Linking, ScrollView, LogBox, RefreshControl, BackHandler,
  Animated, Easing, Dimensions, Platform
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons'; 
import { registerRootComponent } from 'expo';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';

// ==============================================
// 0. KONFIGURASI & VARIABEL GLOBAL
// ==============================================
const MASTER_API_URL = "https://script.google.com/macros/s/AKfycbzqDxviuXaGfnT_SQfg-QfBcNNHQYXnPpZgsdpXzekjRRA29TQI7Ovw7bqBrO53zN7_kw/exec"; 

const STORAGE_KEY = '@zea_guest_data_v36_deepnotif'; // Versi Deep Link Notif
const USER_SESSION_KEY = '@zea_user_session';
const SETTINGS_KEY = '@zea_settings'; 
const WA_NUMBER = "6282131075618";
const AUTO_PULL_INTERVAL = 20000; 
const SPLASH_DURATION = 3000; 

// NAMA CHANNEL NOTIFIKASI KHUSUS
const NOTIF_CHANNEL_ID = 'zea-channel';

const APP_LOGO = require('./assets/logo.png'); 
const { width } = Dimensions.get('window');
const LOGO_SIZE_SPLASH = width * 0.35;

const getDriveImage = (url) => {
  if (!url) return null;
  if (url.includes('drive.google.com')) {
    const id = url.match(/[-\w]{25,}/);
    if (id) return { uri: `https://drive.google.com/uc?export=view&id=${id[0]}` };
  }
  return { uri: url };
};

const DEFAULT_BANNER = { uri: 'https://images.unsplash.com/photo-1519225421980-715cb0202128?q=80&w=600&auto=format&fit=crop' };

LogBox.ignoreLogs(['expo-notifications', 'shouldShowAlert', 'Network request failed']);

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true, shouldPlaySound: true, shouldSetBadge: false,
  }),
});

const safeText = (text) => (text || '').toString().toUpperCase();
const formatRupiah = (angka) => 'Rp ' + parseInt(angka || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");

const formatDateIndo = (dateString) => {
  if (!dateString) return '-';
  const date = new Date(dateString);
  const day = String(date.getDate()).padStart(2, '0');
  const months = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  const month = months[date.getMonth()];
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
};

// ==============================================
// 1. LOGIN SCREEN
// ==============================================
function LoginScreen({ navigation }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => { checkLogin(); }, []);
  const checkLogin = async () => {
    try {
      const session = await AsyncStorage.getItem(USER_SESSION_KEY);
      if (session) navigation.replace('Home', { user: JSON.parse(session) });
    } catch (e) {}
  };

  const handleTestConnection = async () => {
    setLoading(true);
    try {
      const cleanUrl = MASTER_API_URL.trim();
      await fetch(cleanUrl, { method: 'HEAD' }); 
      Alert.alert("Koneksi Bagus! ✅", "Terhubung server Zea Project.");
    } catch (e) {
      Alert.alert("Koneksi Bermasalah", e.message);
    } finally { setLoading(false); }
  };

  const handleLogin = async () => {
    setLoading(true);
    try {
      const cleanUrl = MASTER_API_URL.trim();
      const response = await fetch(cleanUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ email, password }),
        redirect: 'follow'
      });
      const text = await response.text();
      if (text.trim().startsWith('<')) throw new Error("Akses DB Ditolak.");
      const res = JSON.parse(text);
      if (res.status === 'success') {
        await AsyncStorage.setItem(USER_SESSION_KEY, JSON.stringify(res.data));
        navigation.replace('Home', { user: res.data });
      } else { Alert.alert("Gagal", "Email/Password salah."); }
    } catch (err) { Alert.alert("Error Login", err.message); } 
    finally { setLoading(false); }
  };

  return (
    <View style={styles.loginContainer}>
      <StatusBar barStyle="light-content" backgroundColor="#121212" />
      <View style={styles.logoBoxLogin}>
         <Image source={APP_LOGO} style={{width: 60, height: 60, resizeMode: 'contain'}} />
      </View>
      <Text style={styles.title}>ZEA PROJECT</Text>
      <Text style={styles.subtitle}>Arsip Buku Tamu Digital</Text>
      <TextInput style={styles.input} placeholder="Email" placeholderTextColor="#777" value={email} onChangeText={setEmail} autoCapitalize="none"/>
      <TextInput style={styles.input} placeholder="Password" placeholderTextColor="#777" value={password} onChangeText={setPassword} secureTextEntry/>
      <TouchableOpacity style={styles.btnPrimary} onPress={handleLogin} disabled={loading}>
        {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.btnText}>MASUK</Text>}
      </TouchableOpacity>
      <TouchableOpacity style={{marginTop:20}} onPress={handleTestConnection}><Text style={{color:'#777', textDecorationLine:'underline', fontSize:12}}>Tes Koneksi Server</Text></TouchableOpacity>
    </View>
  );
}

// ==============================================
// 2. MAIN HOME SCREEN
// ==============================================
function HomeScreen({ route, navigation }) {
  const { user } = route.params || {};
  const API_URL = user?.api_url ? user.api_url.trim() : null;
  const userPhoto = getDriveImage(user?.photo);
  const userBanner = getDriveImage(user?.banner) || DEFAULT_BANNER;

  const [listTamu, setListTamu] = useState([]);
  const [searchText, setSearchText] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [sidebarVisible, setSidebarVisible] = useState(false);
  const [fontSizeLevel, setFontSizeLevel] = useState('normal'); 

  const [modalFormVisible, setModalFormVisible] = useState(false);
  const [modalDetailVisible, setModalDetailVisible] = useState(false);
  const [modalSettingsVisible, setModalSettingsVisible] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  
  const [editId, setEditId] = useState(null);
  const [nama, setNama] = useState('');
  const [alamat, setAlamat] = useState('');
  const [uang, setUang] = useState('');
  const [kado, setKado] = useState('');
  const [jenis, setJenis] = useState('Putra');
  const [useNotif, setUseNotif] = useState(false);
  const [tglHajatan, setTglHajatan] = useState(new Date());
  
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showQuickDatePicker, setShowQuickDatePicker] = useState(false);

  useEffect(() => {
    const backAction = () => {
      if (sidebarVisible) { setSidebarVisible(false); return true; }
      if (modalFormVisible) { setModalFormVisible(false); return true; }
      if (modalDetailVisible) { setModalDetailVisible(false); return true; }
      if (modalSettingsVisible) { setModalSettingsVisible(false); return true; }
      if (activeTab !== 'dashboard') { setActiveTab('dashboard'); return true; }
      return false;
    };
    const backHandler = BackHandler.addEventListener('hardwareBackPress', backAction);
    return () => backHandler.remove();
  }, [activeTab, sidebarVisible, modalFormVisible, modalDetailVisible, modalSettingsVisible]);

  useEffect(() => { 
    loadData(); loadSettings(); requestPermissions();
    handlePullFromServer(true); 
    const interval = setInterval(() => {
       if (!modalFormVisible && !modalDetailVisible && !modalSettingsVisible) { 
         handlePullFromServer(true); 
       }
    }, AUTO_PULL_INTERVAL);
    return () => clearInterval(interval);
  }, [modalFormVisible, modalDetailVisible, modalSettingsVisible]);

  // === LISTENER NOTIFIKASI DIKLIK (FITUR BARU) ===
  useEffect(() => {
    // Fungsi ini jalan saat notifikasi di-TAP oleh user
    const subscription = Notifications.addNotificationResponseReceivedListener(response => {
      const dataPayload = response.notification.request.content.data;
      
      // Jika ada data tamu di dalam notif
      if (dataPayload && dataPayload.guestData) {
        // Tunggu sebentar agar UI siap
        setTimeout(() => {
           setSelectedItem(dataPayload.guestData); // Isi data tamu
           setModalDetailVisible(true); // Buka Modal Detail
        }, 500);
      }
    });

    return () => subscription.remove();
  }, []);

  const requestPermissions = async () => {
    if (Device.isDevice) {
      try {
        const { status: existingStatus } = await Notifications.getPermissionsAsync();
        let finalStatus = existingStatus;
        if (existingStatus !== 'granted') {
          const { status } = await Notifications.requestPermissionsAsync();
          finalStatus = status;
        }
        
        if (Platform.OS === 'android') {
          await Notifications.setNotificationChannelAsync(NOTIF_CHANNEL_ID, {
            name: 'Zea Custom Sound',
            importance: Notifications.AndroidImportance.MAX,
            vibrationPattern: [0, 250, 250, 250],
            lightColor: '#00fb86',
            sound: 'nada.wav', 
          });
        }
      } catch (e) {
        console.log("Error Notif Permission:", e);
      }
    }
  };

  const loadData = async () => {
    try {
      const json = await AsyncStorage.getItem(STORAGE_KEY);
      if (json) setListTamu(JSON.parse(json));
    } catch(e) {}
  };

  const loadSettings = async () => {
    try {
      const setting = await AsyncStorage.getItem(SETTINGS_KEY);
      if (setting) setFontSizeLevel(setting);
    } catch(e) {}
  };

  const saveLocal = async (data) => {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    setListTamu(data);
  };

  const saveSettings = async (level) => {
    await AsyncStorage.setItem(SETTINGS_KEY, level);
    setFontSizeLevel(level);
  };

  const getFontSize = (type) => {
    const sizes = { normal: { name: 16, addr: 13 }, large: { name: 18, addr: 14 }, extra: { name: 22, addr: 16 } };
    return sizes[fontSizeLevel][type] || 16;
  };

  const handlePushItem = async (item, action = 'upsert') => {
    if (!API_URL) return;
    try {
      const payload = { ...item, action }; 
      await fetch(API_URL, {
        method: 'POST', headers: { 'Content-Type':'text/plain;charset=utf-8'},
        body: JSON.stringify(payload), redirect: 'follow'
      });
    } catch (e) { console.log("Push Error:", e.message); }
  };

  const handlePullFromServer = async (silent = false) => {
    if (!API_URL) return;
    if (!silent) setIsSyncing(true);
    try {
      const resGet = await fetch(API_URL);
      const dataGet = await resGet.json();
      const uniqueData = Array.from(new Map(dataGet.map(item => [item.id, item])).values());
      saveLocal(uniqueData);
      if (!silent) Alert.alert("Sync Selesai ✅", `Data Terbaru: ${uniqueData.length} Tamu`);
    } catch (e) { 
      if (!silent) Alert.alert("Gagal Sync", "Cek internet."); 
    } finally { 
      if (!silent) setIsSyncing(false); 
      setRefreshing(false);
    }
  };

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    handlePullFromServer();
  }, []);

  const handleLogout = () => {
    Alert.alert("Logout", "Keluar aplikasi?", [
      { text: "Batal" },
      { text: "Keluar", onPress: async () => {
          await AsyncStorage.removeItem(USER_SESSION_KEY);
          navigation.replace('Login');
      }}
    ]);
  };

  const updateLocalAndPush = (newData, changedItem, action = 'upsert') => {
    saveLocal(newData);
    handlePushItem(changedItem, action);
  };

  const handleToggleReturned = () => {
    const newStatus = !selectedItem.sudah_dikembalikan;
    const updatedItem = { ...selectedItem, sudah_dikembalikan: newStatus };
    const newData = listTamu.map(item => item.id === selectedItem.id ? updatedItem : item);
    
    setSelectedItem(updatedItem);
    updateLocalAndPush(newData, updatedItem, 'upsert');
  };

  const handleToggleNotifDirectly = (value) => {
    if (value) { setTglHajatan(new Date()); setShowQuickDatePicker(true); } 
    else {
      const updatedItem = { ...selectedItem, tgl_hajatan: null };
      const newData = listTamu.map(item => item.id === selectedItem.id ? updatedItem : item);
      setSelectedItem(updatedItem);
      updateLocalAndPush(newData, updatedItem, 'upsert');
    }
  };

  // === FUNGSI NOTIFIKASI DENGAN PAYLOAD DATA ===
  const scheduleMyNotification = async (title, body, dataPayload, dateTrigger = null) => {
    try {
        await Notifications.scheduleNotificationAsync({
            content: {
                title: title,
                body: body,
                sound: 'nada.wav',
                data: { guestData: dataPayload } // <--- INI KUNCINYA (Kirim Data Tamu)
            },
            trigger: dateTrigger ? { date: dateTrigger, channelId: NOTIF_CHANNEL_ID } : { channelId: NOTIF_CHANNEL_ID },
        });
    } catch (e) {
        console.log("Error Schedule:", e);
    }
  };

  const handleQuickDateChange = async (event, selectedDate) => {
    if (Platform.OS !== 'web') setShowQuickDatePicker(false);
    if (selectedDate) {
      const finalDate = selectedDate.toISOString();
      const updatedItem = { ...selectedItem, tgl_hajatan: finalDate };
      const newData = listTamu.map(item => item.id === selectedItem.id ? updatedItem : item);
      setSelectedItem(updatedItem);
      updateLocalAndPush(newData, updatedItem, 'upsert');

      // 1. Notif Langsung (Konfirmasi) - Bawa Data Tamu
      await scheduleMyNotification(
          "✅ Pengingat Disetel", 
          `Notifikasi untuk ${selectedItem.nama} disetel tgl ${formatDateIndo(selectedDate)}`,
          updatedItem // Kirim data item terbaru
      );

      // 2. Notif H-1 (Sehari Sebelumnya) - Bawa Data Tamu
      const hMin1 = new Date(selectedDate);
      hMin1.setDate(selectedDate.getDate() - 1); 
      hMin1.setHours(8, 0, 0); 

      if (hMin1 > new Date()) {
         await scheduleMyNotification(
             "🔔 Jadwal Hajatan!", 
             `Nama: ${selectedItem.nama} pada ${formatDateIndo(selectedDate)}`,
             updatedItem, // Kirim data item terbaru
             hMin1
         );
      }
    }
  };

  const openForm = (item = null) => {
    if (item) {
      setEditId(item.id); setNama(item.nama); setAlamat(item.alamat); 
      setUang(item.uang.toString()); setKado(item.kado); setJenis(item.jenis);
      if (item.tgl_hajatan) { setUseNotif(true); setTglHajatan(new Date(item.tgl_hajatan)); } 
      else { setUseNotif(false); setTglHajatan(new Date()); }
    } else {
      setEditId(null); setNama(''); setAlamat(''); setUang(''); 
      setKado(''); setJenis('Putra'); setUseNotif(false); setTglHajatan(new Date());
    }
    setModalDetailVisible(false);
    setModalFormVisible(true);
  };

  const handleSimpan = async () => {
    if (!nama || !alamat) { Alert.alert("Wajib", "Isi Nama & Alamat"); return; }
    let newData = [...listTamu];
    const finalDate = useNotif ? tglHajatan.toISOString() : null;
    const dataInput = {
      id: editId ? editId : Date.now().toString(),
      nama: nama.toUpperCase(), alamat: alamat.toUpperCase(),
      uang: uang.replace(/[^0-9]/g, ''), kado: kado.toUpperCase(),
      jenis: jenis, tgl_hajatan: finalDate, timestamp: new Date().toISOString(),
      sudah_dikembalikan: editId ? listTamu.find(x=>x.id===editId)?.sudah_dikembalikan : false 
    };

    if (useNotif && finalDate) {
        // 1. Notif Konfirmasi - Bawa Data Input
        await scheduleMyNotification(
            "✅ Pengingat Disetel", 
            `Notifikasi untuk ${nama.toUpperCase()} disetel tgl ${formatDateIndo(tglHajatan)}`,
            dataInput
        );

        // 2. Notif H-1 - Bawa Data Input
        const hMin1 = new Date(tglHajatan);
        hMin1.setDate(tglHajatan.getDate() - 1); 
        hMin1.setHours(8, 0, 0); 

        if (hMin1 > new Date()) {
            await scheduleMyNotification(
                "🔔 Besok Hajatan!", 
                `Persiapan! Besok adalah hari hajatan ${nama.toUpperCase()}.`,
                dataInput,
                hMin1
            );
        }
    }

    if (editId) {
      const idx = newData.findIndex(x => x.id === editId);
      newData[idx] = dataInput;
    } else { newData.unshift(dataInput); }
    setModalFormVisible(false);
    updateLocalAndPush(newData, dataInput, 'upsert');
  };

  const handleHapus = (id) => {
    Alert.alert("Hapus Permanen?", "Data tidak bisa dikembalikan.", [
      { text: "Batal" },
      { text: "Hapus", style: "destructive", onPress: () => {
        const filtered = listTamu.filter(x => x.id !== id);
        setModalFormVisible(false);
        updateLocalAndPush(filtered, { id: id }, 'delete');
      }}
    ]);
  };

  const openWA = () => Linking.openURL(`whatsapp://send?phone=${WA_NUMBER}&text=Halo Admin Zea Project, saya butuh bantuan Aplikasi data tamu.`);

  const renderContent = () => {
    if (activeTab === 'dashboard') {
      const filtered = listTamu.filter(x => safeText(x.nama).includes(searchText.toUpperCase()) || safeText(x.alamat).includes(searchText.toUpperCase()));
      return (
        <View style={{flex:1}}>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={20} color="#777" />
            <TextInput style={styles.inputSearch} placeholder="Cari Tamu...(Nama / Alamat)" placeholderTextColor="#777" value={searchText} onChangeText={setSearchText} />
          </View>
          <FlatList 
            data={filtered} keyExtractor={x => x.id} contentContainerStyle={{paddingBottom:80}}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#00fb86']} tintColor="#00fb86" />}
            renderItem={({item}) => (
              <TouchableOpacity style={styles.card} onPress={() => { setSelectedItem(item); setModalDetailVisible(true); }}>
                <View style={styles.cardLeft}><View style={[styles.avatar, item.sudah_dikembalikan && {borderColor:'#00fb86', borderWidth:1}]}><Text style={styles.avatarText}>{safeText(item.nama).charAt(0)}</Text></View></View>
                <View style={styles.cardCenter}>
                  <Text style={[styles.cardName, {fontSize: getFontSize('name')}]}>{item.nama}</Text>
                  <Text style={[styles.cardAddr, {fontSize: getFontSize('addr')}]}>{item.alamat}</Text>
                  {item.sudah_dikembalikan && <Text style={{color:'#00fb86', fontSize:11, fontStyle:'italic'}}>✓ Sudah Dikembalikan</Text>}
                </View>
                <View style={styles.cardRight}>
                  <Text style={[styles.cardMoney, {fontSize: 16}]}>{formatRupiah(item.uang)}</Text>
                  {item.tgl_hajatan && <Text style={{color:'#f39c12', fontSize:10, textAlign:'right'}}>📅 {formatDateIndo(item.tgl_hajatan).split(' ')[0]}</Text>}
                </View>
              </TouchableOpacity>
            )}
          />
        </View>
      );
    }
    if (activeTab === 'rekap') {
      const getRekap = (type) => {
        const filtered = listTamu.filter(t => t.jenis === type);
        const total = filtered.reduce((acc, curr) => acc + parseInt(curr.uang || 0), 0);
        return { count: filtered.length, total };
      };
      const putra = getRekap('Putra'); const putri = getRekap('Putri'); const manten = getRekap('Manten');
      const totalSemua = listTamu.reduce((acc, curr) => acc + parseInt(curr.uang || 0), 0);
      const listKembali = listTamu.filter(t => t.sudah_dikembalikan);
      const totalKembali = listKembali.reduce((acc, curr) => acc + parseInt(curr.uang || 0), 0);
      const countKembali = listKembali.length;

      return (
        <ScrollView 
          style={{flex:1, padding:15}}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#007f44ff']} tintColor="#00846aff" />}
        >
          <Image source={userBanner} style={styles.rekapBanner} />
          <Text style={styles.sectionTitle}>Ringkasan Keuangan</Text>
          <View style={styles.cardRekapTotal}>
             <Text style={{color:'#000', fontSize:20}}>Total Uang</Text>
             <Text style={{color:'#000', fontSize:28, fontWeight:'bold'}}>{formatRupiah(totalSemua)}</Text>
             <Text style={{color:'#00674fff', fontSize:20, fontWeight:'bold'}}>Dari {listTamu.length} Total Tamu</Text>
          </View>
          <View style={styles.rowRekap}>
             <View style={styles.cardRekapSmall}><Text style={styles.lblRekap}>TAMU PUTRA</Text><Text style={styles.valRekap}>{putra.count} Orang</Text><Text style={styles.moneyRekap}>{formatRupiah(putra.total)}</Text></View>
             <View style={styles.cardRekapSmall}><Text style={styles.lblRekap}>TAMU PUTRI</Text><Text style={styles.valRekap}>{putri.count} Orang</Text><Text style={styles.moneyRekap}>{formatRupiah(putri.total)}</Text></View>
          </View>
          <View style={[styles.cardRekapSmall, {width:'100%', marginTop:10}]}><Text style={styles.lblRekap}>TAMU MANTEN</Text><Text style={styles.valRekap}>{manten.count} Orang</Text><Text style={styles.moneyRekap}>{formatRupiah(manten.total)}</Text></View>
          <View style={[styles.cardRekapTotal, {backgroundColor:'#2c3e50', marginTop: 15, marginBottom:50}]}>
             <Text style={{color:'#fff', fontSize:18}}>✓ Sudah Kembali/Dikembalikan</Text>
             <Text style={{color:'#00fb86', fontSize:24, fontWeight:'bold'}}>{formatRupiah(totalKembali)}</Text>
             <Text style={{color:'#aaa', fontSize:16}}>Dari {countKembali} Tamu</Text>
          </View>
        </ScrollView>
      );
    }
    if (activeTab === 'hajatan') {
      const hajatanList = listTamu.filter(t => t.tgl_hajatan).sort((a,b) => new Date(a.tgl_hajatan) - new Date(b.tgl_hajatan));
      return (
        <View style={{flex:1, padding:15}}>
          <Text style={styles.sectionTitle}>Jadwal Hajatan</Text>
          {hajatanList.length === 0 ? <Text style={{color:'#555', textAlign:'center', marginTop:50}}>Belum ada jadwal hajatan.</Text> : (
             <FlatList data={hajatanList} keyExtractor={x=>x.id} 
               refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#00fb86']} tintColor="#00fb86" />}
               renderItem={({item}) => (
                <TouchableOpacity style={styles.cardHajatan} onPress={() => { setSelectedItem(item); setModalDetailVisible(true); }}>
                  <View style={styles.dateBox}>
                     <Text style={styles.dateNum}>{new Date(item.tgl_hajatan).getDate()}</Text>
                     <Text style={styles.dateMonth}>{new Date(item.tgl_hajatan).toLocaleString('id-ID', {month:'short'})}</Text>
                  </View>
                  <View style={{flex:1, marginLeft:15}}>
                     <Text style={[styles.hajatanName, {fontSize: getFontSize('name')}]}>{item.nama}</Text>
                     <Text style={[styles.hajatanDate]}>📅 {formatDateIndo(item.tgl_hajatan)}</Text> 
                     <Text style={styles.hajatanAddr}>{item.alamat}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color="#555" />
                </TouchableOpacity>
             )} />
          )}
        </View>
      );
    }
    if (activeTab === 'returned') {
      const returnedList = listTamu.filter(t => t.sudah_dikembalikan);
      return (
        <View style={{flex:1}}>
           <View style={{padding:15, paddingBottom:0}}><Text style={styles.sectionTitle}>Tamu Dikembalikan</Text></View>
           {returnedList.length === 0 ? <Text style={{color:'#555', textAlign:'center', marginTop:50}}>Belum ada data dikembalikan.</Text> : (
             <FlatList 
               data={returnedList} keyExtractor={x => x.id} contentContainerStyle={{paddingBottom:80}}
               refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#00fb86']} tintColor="#00fb86" />}
               renderItem={({item}) => (
                 <TouchableOpacity style={styles.card} onPress={() => { setSelectedItem(item); setModalDetailVisible(true); }}>
                   <View style={styles.cardLeft}><View style={[styles.avatar, {borderColor:'#00fb86', borderWidth:1}]}><Ionicons name="checkmark" size={20} color="#00fb86"/></View></View>
                   <View style={styles.cardCenter}>
                     <Text style={[styles.cardName, {fontSize: getFontSize('name')}]}>{item.nama}</Text>
                     <Text style={[styles.cardAddr, {fontSize: getFontSize('addr')}]}>{item.alamat}</Text>
                   </View>
                   <View style={styles.cardRight}><Text style={styles.cardMoney}>{formatRupiah(item.uang)}</Text></View>
                 </TouchableOpacity>
               )}
             />
           )}
        </View>
      );
    }
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right', 'bottom']}>
        <StatusBar barStyle="light-content" backgroundColor="#121212" />
        <View style={styles.header}>
          <TouchableOpacity onPress={() => setSidebarVisible(true)} style={{padding:5}}><Ionicons name="menu" size={30} color="#00ff91ff" /></TouchableOpacity>
          <Text style={styles.headerTitle}>{activeTab === 'dashboard' ? 'Buku Tamu' : activeTab === 'rekap' ? 'Rekapitulasi' : activeTab === 'hajatan' ? 'Jadwal' : 'Tamu Dikembalikan'}</Text>
          <TouchableOpacity onPress={() => handlePullFromServer(false)} disabled={isSyncing} style={{padding:5}}>{isSyncing ? <ActivityIndicator size="small" color="#00fb86"/> : <Ionicons name="cloud-download-outline" size={24} color="#00fb86" />}</TouchableOpacity>
        </View>
        
        {renderContent()}
        
        <View style={styles.tabBar}>
           <TouchableOpacity style={styles.tabItem} onPress={()=>setActiveTab('dashboard')}><Ionicons name={activeTab==='dashboard'?'apps':'apps'} size={22} color={activeTab==='dashboard'?'#00fb86':'#777'} /><Text style={[styles.tabLabel, {color:activeTab==='dashboard'?'#00fb86':'#777'}]}>Home</Text></TouchableOpacity>
           <TouchableOpacity style={styles.tabItem} onPress={()=>setActiveTab('rekap')}><Ionicons name={activeTab==='rekap'?'people':'people'} size={22} color={activeTab==='rekap'?'#00fb86':'#777'} /><Text style={[styles.tabLabel, {color:activeTab==='rekap'?'#00fb86':'#777'}]}>Rekap</Text></TouchableOpacity>
           <View style={{width:60, height:60, marginTop:-30}}><TouchableOpacity style={styles.fabCenter} onPress={() => openForm(null)}><Ionicons name="add-circle" size={42} color="#000" /></TouchableOpacity></View>
           <TouchableOpacity style={styles.tabItem} onPress={()=>setActiveTab('hajatan')}><Ionicons name={activeTab==='hajatan'?'notifications':'notifications'} size={22} color={activeTab==='hajatan'?'#00fb86':'#777'} /><Text style={[styles.tabLabel, {color:activeTab==='hajatan'?'#00fb86':'#777'}]}>Jadwal</Text></TouchableOpacity>
           <TouchableOpacity style={styles.tabItem} onPress={()=>setActiveTab('returned')}><Ionicons name={activeTab==='returned'?'checkmark-circle':'checkmark-circle'} size={22} color={activeTab==='returned'?'#00fb86':'#777'} /><Text style={[styles.tabLabel, {color:activeTab==='returned'?'#00fb86':'#777'}]}>Kembali</Text></TouchableOpacity>
        </View>

        <Modal visible={sidebarVisible} animationType="fade" transparent={true}>
           <View style={{flex:1, flexDirection:'row'}}>
              <View style={styles.sidebar}>
                 <View style={styles.sidebarHeader}>
                    <Image source={userBanner} style={styles.sidebarBgImage} />
                    <View style={styles.sidebarOverlay} />
                    <View style={styles.sidebarHeaderContent}>
                        {userPhoto ? (
                          <Image source={userPhoto} style={styles.profilePicImg} />
                        ) : (
                          <View style={styles.profilePic}><Text style={{fontSize:40, color:'#000', fontWeight:'bold'}}>{user?.name?.charAt(0) || 'U'}</Text></View>
                        )}
                        <Text style={styles.profileName}>{user?.name || 'Tuan Rumah'}</Text>
                        <Text style={styles.profileEmail}>{user?.email}</Text>
                    </View>
                 </View>
                 <View style={styles.sidebarMenu}>
                    <TouchableOpacity style={styles.menuItem} onPress={()=>{setSidebarVisible(false); setModalSettingsVisible(true);}}>
                       <Ionicons name="settings-outline" size={24} color="#6fff00ff"/>
                       <Text style={styles.menuText}>Pengaturan Tampilan</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.menuItem} onPress={openWA}><Ionicons name="logo-whatsapp" size={24} color="#00fb86"/><Text style={styles.menuText}>Pusat Bantuan</Text></TouchableOpacity>
                    <TouchableOpacity style={styles.menuItem} onPress={()=>Alert.alert("Tentang Aplikasi","Zea Project V.3.0.0 - Adalah Buku Tamu Digital yang didesain dan dirancang sesuai kebutuhan pengguna, pembelian Aplikasi ini hanya sekali untuk seumur hidup. Keamanan Data Anda sudah kami jamin, tersimpan didalam Database kami dengan tingkat keamanan yang tinggi.  (Admin: Paris - 082131075618)")}><Ionicons name="information-circle-outline" size={24} color="#fff"/><Text style={styles.menuText}>Tentang Aplikasi</Text></TouchableOpacity>
                    <TouchableOpacity style={[styles.menuItem, {marginTop:'auto', marginBottom:20}]} onPress={()=>{setSidebarVisible(false); handleLogout();}}>
                       <Ionicons name="log-out-outline" size={24} color="#ff4444"/><Text style={[styles.menuText, {color:'#ff4444'}]}>Keluar Akun</Text>
                    </TouchableOpacity>
                 </View>
              </View>
              <TouchableOpacity style={{flex:1, backgroundColor:'rgba(0,0,0,0.5)'}} onPress={()=>setSidebarVisible(false)} />
           </View>
        </Modal>

        <Modal visible={modalSettingsVisible} animationType="slide" transparent={true}>
          <View style={styles.modalOverlay}>
             <View style={styles.modalContent}>
                <Text style={styles.modalTitle}>Ukuran Huruf</Text>
                <View style={styles.settingCard}>
                  {['normal','large','extra'].map(lvl => (
                    <TouchableOpacity key={lvl} onPress={()=>saveSettings(lvl)} style={[styles.settingOpt, fontSizeLevel===lvl && styles.settingOptActive]}>
                       <Text style={{color:fontSizeLevel===lvl?'#000':'#aaa', fontSize: lvl==='normal'?14:lvl==='large'?16:20}}>
                         {lvl==='normal'?'Normal (Default)':lvl==='large'?'Besar':'Extra Besar'}
                       </Text>
                       {fontSizeLevel===lvl && <Ionicons name="checkmark-circle" size={20} color="#000"/>}
                    </TouchableOpacity>
                  ))}
                </View>
                <TouchableOpacity style={styles.btnClose} onPress={() => setModalSettingsVisible(false)}><Text style={{color:'#aaa'}}>✖ Tutup</Text></TouchableOpacity>
             </View>
          </View>
        </Modal>

        <Modal visible={modalDetailVisible} animationType="fade" transparent={true}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={styles.detailHeader}>
                <View style={styles.detailAvatar}><Text style={styles.detailAvatarText}>{safeText(selectedItem?.nama).charAt(0)}</Text></View>
                <Text style={styles.detailName}>{selectedItem?.nama}</Text>
                <Text style={styles.detailAddr}>{selectedItem?.alamat}</Text>
                {selectedItem?.sudah_dikembalikan && <Text style={{color:'#00fb86', fontWeight:'bold', marginTop:5}}>✓ DIKEMBALIKAN</Text>}
              </View>
              <View style={styles.detailInfo}>
                <View style={styles.rowInfo}>
                   <Text style={styles.label}>Nominal:</Text>
                   <Text style={[styles.val, {color:'#00fb86', fontSize:24}]}>{formatRupiah(selectedItem?.uang)}</Text>
                </View>
                <View style={styles.rowInfo}><Text style={styles.label}>Gawan:</Text><Text style={styles.val}>{selectedItem?.kado || '-'}</Text></View>
                <View style={styles.rowInfo}><Text style={styles.label}>Tamu:</Text><Text style={styles.val}>{selectedItem?.jenis}</Text></View>
              </View>
              
              <View style={{flexDirection:'row', gap:10, marginTop:15}}>
                 <TouchableOpacity style={styles.btnActionEdit} onPress={() => openForm(selectedItem)}>
                    <Ionicons name="brush" size={18} color="#000" /><Text style={{fontWeight:'bold'}}> EDIT</Text>
                 </TouchableOpacity>

                 <TouchableOpacity style={[styles.btnReturnSimple, selectedItem?.sudah_dikembalikan && {backgroundColor:'#00fb86'}]} onPress={handleToggleReturned}>
                    <Ionicons name={selectedItem?.sudah_dikembalikan ? "checkmark-circle" : "arrow-undo-circle-outline"} size={18} color={selectedItem?.sudah_dikembalikan ? "#000" : "#00fb86"} />
                    <Text style={{color: selectedItem?.sudah_dikembalikan ? "#000" : "#00fb86", fontWeight:'bold', marginLeft:5, fontSize:12}}>
                       {selectedItem?.sudah_dikembalikan ? "SUDAH KEMBALI" : "TANDAI KEMBALI"}
                    </Text>
                 </TouchableOpacity>
              </View>

              <View style={[styles.btnDirectToggle, {marginTop:10}]}>
                   <Text style={{color:'#aaa', fontSize:12}}>
                      {selectedItem?.tgl_hajatan ? `📅 Ingatkan: ${formatDateIndo(selectedItem.tgl_hajatan)}` : '🔔 Pasang Pengingat Hajatan?'}
                   </Text>
                   <Switch trackColor={{false:"#767577", true:"#00fb86"}} thumbColor={selectedItem?.tgl_hajatan ? "#fff" : "#f4f3f4"} value={!!selectedItem?.tgl_hajatan} onValueChange={handleToggleNotifDirectly}/>
              </View>

              <TouchableOpacity style={styles.btnClose} onPress={() => setModalDetailVisible(false)}><Text style={{color:'#aaa'}}>✖ Tutup</Text></TouchableOpacity>
            </View>
          </View>
        </Modal>

        {showQuickDatePicker && <DateTimePicker value={tglHajatan} mode="date" display="default" onChange={handleQuickDateChange} />}

        <Modal visible={modalFormVisible} animationType="slide" transparent={true}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>{editId ? 'Edit Data' : 'Tambah Tamu'}</Text>
              <TextInput style={styles.input} placeholder="Nama" value={nama} onChangeText={setNama} autoCapitalize="characters" placeholderTextColor="#555"/>
              <TextInput style={styles.input} placeholder="Alamat" value={alamat} onChangeText={setAlamat} autoCapitalize="characters" placeholderTextColor="#555"/>
              
              <View style={{flexDirection:'row', gap:10}}>
                <View style={[styles.input, {flex:1, flexDirection:'row', alignItems:'center', paddingHorizontal:0, overflow:'hidden'}]}>
                  <TextInput
                    style={{flex:1, color:'#fff', paddingHorizontal:12, height:'100%'}}
                    placeholder="Rp"
                    placeholderTextColor="#555"
                    value={uang}
                    onChangeText={setUang}
                    keyboardType="numeric"
                  />
                  <TouchableOpacity
                    onPress={() => setUang(prev => prev + '000')}
                    style={{backgroundColor:'#333', height:'100%', justifyContent:'center', paddingHorizontal:10, borderLeftWidth:1, borderLeftColor:'#444'}}
                  >
                    <Text style={{color:'#00fb86', fontWeight:'bold', fontSize:14}}>+000</Text>
                  </TouchableOpacity>
                </View>
                <TextInput style={[styles.input, {flex:1}]} placeholder="Barang" value={kado} onChangeText={setKado} autoCapitalize="characters" placeholderTextColor="#555"/>
              </View>

              <View style={styles.switchRow}>
                <Text style={{color:'#fff'}}>Ingatkan Hajatan?</Text>
                <Switch value={useNotif} onValueChange={(v) => { setUseNotif(v); if(v && Platform.OS !== 'web') setShowDatePicker(true); }} trackColor={{false:"#767577", true:"#00fb86"}} thumbColor={useNotif ? "#fff" : "#f4f3f4"} />
              </View>

              {useNotif && (
                Platform.OS === 'web' ? (
                    <View style={[styles.input, {justifyContent:'center'}]}>
                        <DateTimePicker
                            value={tglHajatan}
                            mode="date"
                            display="default"
                            onChange={(event, selectedDate) => {
                                if(selectedDate) setTglHajatan(selectedDate);
                            }}
                            style={{width:'100%', backgroundColor:'transparent'}}
                        />
                    </View>
                ) : (
                    <>
                        <TouchableOpacity onPress={() => setShowDatePicker(true)} style={styles.dateBtn}>
                            <Ionicons name="calendar" size={16} color="#00fb86" />
                            <Text style={{color:'#fff', marginLeft:5}}>{formatDateIndo(tglHajatan)}</Text>
                        </TouchableOpacity>
                        {showDatePicker && (
                            <DateTimePicker
                                value={tglHajatan}
                                mode="date"
                                display="default"
                                onChange={(event, selectedDate) => {
                                    setShowDatePicker(false);
                                    if (selectedDate) setTglHajatan(selectedDate);
                                }}
                            />
                        )}
                    </>
                )
              )}

              <View style={styles.typeContainer}>{['Putra', 'Putri', 'Manten'].map(j => (<TouchableOpacity key={j} style={[styles.typeBtn, jenis===j && styles.typeBtnActive]} onPress={()=>setJenis(j)}><Text style={[styles.typeText, jenis===j && {color:'#000', fontWeight:'bold'}]}>{j}</Text></TouchableOpacity>))}</View>
              <View style={styles.modalBtnRow}>
                <TouchableOpacity onPress={() => setModalFormVisible(false)} style={{padding:10}}><Text style={{color:'#fff'}}>Batal</Text></TouchableOpacity>
                <TouchableOpacity onPress={handleSimpan} style={styles.btnPrimarySmall}><Text style={styles.btnTextSmall}>SIMPAN</Text></TouchableOpacity>
              </View>
              {editId && <TouchableOpacity style={{marginTop:20, alignSelf:'center'}} onPress={() => handleHapus(editId)}><Text style={{color:'#ff4444', textDecorationLine:'underline'}}>Hapus Data Ini Permanen</Text></TouchableOpacity>}
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

// ... AppContent, Stack, MainApp ... (Sama)

function AppContent() {
  const [isShowSplash, setIsShowSplash] = useState(true);
  const fadeAnim = useRef(new Animated.Value(0)).current; 
  const scaleAnim = useRef(new Animated.Value(0.9)).current; 

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: SPLASH_DURATION / 2, 
        useNativeDriver: true,
      }),
      Animated.timing(scaleAnim, {
        toValue: 1.1, 
        duration: SPLASH_DURATION, 
        easing: Easing.out(Easing.cubic), 
        useNativeDriver: true,
      })
    ]).start();

    const timer = setTimeout(() => setIsShowSplash(false), SPLASH_DURATION);
    return () => clearTimeout(timer);
  }, []);

  if (isShowSplash) {
    return (
       <View style={{flex:1, backgroundColor:'#121212', justifyContent:'center', alignItems:'center'}}>
          <Animated.View style={{opacity: fadeAnim, transform:[{scale: scaleAnim}], alignItems:'center', justifyContent:'center', flex:1}}>
             <Image source={APP_LOGO} style={{width: LOGO_SIZE_SPLASH, height: LOGO_SIZE_SPLASH, resizeMode: 'contain'}} />
          </Animated.View>
          <View style={{position:'absolute', bottom: 50}}><ActivityIndicator size="large" color="#00fb86" /></View>
       </View>
    );
  }

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Login" component={LoginScreen} />
      <Stack.Screen name="Home" component={HomeScreen} />
    </Stack.Navigator>
  );
}

const Stack = createNativeStackNavigator(); 

function MainApp() {
  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <AppContent />
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
export default MainApp; 
registerRootComponent(MainApp);

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#121212' },
  header: { backgroundColor: '#1e1e1e', padding: 15, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderColor: '#333' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  tabBar: { flexDirection:'row', backgroundColor:'#1e1e1e', height:65, borderTopWidth:1, borderColor:'#333', alignItems:'center' },
  tabItem: { flex:1, justifyContent:'center', alignItems:'center', height:'100%' },
  tabLabel: { fontSize:10, marginTop:2 },
  fabCenter: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#00fb86', justifyContent: 'center', alignItems: 'center', elevation: 5, shadowColor:'#00fb86', shadowOpacity:0.5, shadowRadius:10 },
  settingCard: { backgroundColor:'#1e1e1e', padding:15, borderRadius:12, marginBottom:10 },
  settingOpt: { flexDirection:'row', justifyContent:'space-between', padding:15, borderRadius:8, backgroundColor:'#252525', marginBottom:10 },
  settingOptActive: { backgroundColor:'#00fb86' },
  sidebar: { width: '80%', backgroundColor: '#181818', height:'100%' },
  sidebarHeader: { backgroundColor:'#1e1e1e', alignItems:'center', borderBottomWidth:1, borderColor:'#333', overflow: 'hidden' },
  sidebarBgImage: { position: 'absolute', width: '100%', height: '150%', resizeMode: 'cover', opacity: 0.3 }, 
  sidebarOverlay: { position: 'absolute', width: '100%', height: '150%', backgroundColor: 'rgba(0,0,0,0.85)' },
  sidebarHeaderContent: { padding: 30, alignItems: 'center', width: '100%' },
  profilePic: { width:80, height:80, borderRadius:40, backgroundColor:'#00fb86', justifyContent:'center', alignItems:'center', marginBottom:10 },
  profilePicImg: { width:80, height:80, borderRadius:40, marginBottom:10, borderWidth:2, borderColor:'#00fb86' },
  profileName: { color:'#fff', fontWeight:'bold', fontSize:18 },
  profileEmail: { color:'#aaa', fontSize:12 },
  sidebarMenu: { padding:20, flex:1 },
  menuItem: { flexDirection:'row', alignItems:'center', marginBottom:25, gap:15 },
  menuText: { color:'#fff', fontSize:16 },
  sectionTitle: { color:'#00fb86', fontSize:20, fontWeight:'bold', marginBottom:15 },
  cardRekapTotal: { backgroundColor:'#00fb86', padding:20, borderRadius:15, marginBottom:15 },
  rowRekap: { flexDirection:'row', gap:10 },
  cardRekapSmall: { flex:1, backgroundColor:'#1e1e1e', padding:15, borderRadius:12, alignItems:'center', borderWidth:1, borderColor:'#333' },
  lblRekap: { color:'#aaa', fontSize:10, marginBottom:5 },
  valRekap: { color:'#fff', fontWeight:'bold', fontSize:18 },
  moneyRekap: { color:'#00fb86', fontSize:12, marginTop:5 },
  cardHajatan: { flexDirection:'row', backgroundColor:'#1e1e1e', marginBottom:10, borderRadius:12, padding:15, alignItems:'center' },
  dateBox: { backgroundColor:'#333', padding:10, borderRadius:8, alignItems:'center', width:60 },
  dateNum: { color:'#00fb86', fontWeight:'bold', fontSize:20 },
  dateMonth: { color:'#fff', fontSize:10 },
  hajatanName: { color:'#fff', fontWeight:'bold', fontSize:16 },
  hajatanDate: { color:'#f39c12', fontWeight:'bold', fontSize:12, marginBottom:2 },
  hajatanAddr: { color:'#aaa', fontSize:12 },
  hajatanNote: { color:'#aaa', fontSize:11, marginTop:2 },
  searchBox: { flexDirection: 'row', backgroundColor: '#252525', margin: 15, padding: 10, borderRadius: 10, alignItems: 'center' },
  inputSearch: { flex: 1, marginLeft: 10, color: '#fff' },
  card: { flexDirection: 'row', backgroundColor: '#1e1e1e', marginHorizontal: 15, marginBottom: 10, padding: 15, borderRadius: 12, alignItems: 'center' },
  cardLeft: { marginRight: 15 },
  avatar: { width: 45, height: 45, borderRadius: 25, backgroundColor: '#333', justifyContent: 'center', alignItems: 'center' }, avatarText: { color: '#00fb86', fontWeight: 'bold', fontSize: 18 },
  cardCenter: { flex: 1 }, cardName: { color: '#fff', fontWeight: 'bold' }, cardAddr: { color: '#aaa', fontSize: 12 },
  cardRight: { alignItems: 'flex-end' }, 
  cardMoney: { color: '#00fb86', fontWeight: 'bold', fontSize: 16 }, 
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center' },
  modalContent: { width: '85%', backgroundColor: '#1e1e1e', borderRadius: 15, padding: 20, borderWidth: 1, borderColor: '#333' },
  detailHeader: { alignItems: 'center', marginBottom: 20 },
  detailAvatar: { width: 70, height: 70, borderRadius: 35, backgroundColor: '#333', justifyContent: 'center', alignItems: 'center', marginBottom: 10, borderWidth:1, borderColor:'#00fb86' },
  detailAvatarText: { fontSize: 30, color: '#00fb86', fontWeight: 'bold' },
  detailName: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
  detailAddr: { color: '#aaa' },
  detailInfo: { backgroundColor: '#252525', padding: 15, borderRadius: 10, marginBottom: 20 },
  rowInfo: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 },
  label: { color: '#aaa' }, val: { color: '#fff', fontWeight: 'bold' },
  btnActionEdit: { flex: 2, backgroundColor: '#00fb86', padding: 10, borderRadius: 8, alignItems: 'center', flexDirection:'row', justifyContent:'center', height: 45 },
  btnReturnSimple: { flex: 2, borderColor: '#00fb86', borderWidth:1, padding: 10, borderRadius: 8, alignItems: 'center', flexDirection:'row', justifyContent:'center', height: 45 },
  btnDirectToggle: { flexDirection:'row', justifyContent:'space-between', backgroundColor:'#252525', borderRadius:8, alignItems:'center', height: 50, paddingHorizontal:15 },
  btnClose: { alignSelf: 'center', padding: 10, marginTop:10 },
  modalTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold', marginBottom: 15, textAlign: 'center' },
  input: { backgroundColor: '#252525', color: '#fff', paddingHorizontal: 12, height: 50, borderRadius: 8, marginBottom: 15, borderWidth: 1, borderColor: '#333', justifyContent: 'center' },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15, backgroundColor: '#252525', padding: 10, borderRadius: 8 },
  dateBtn: { flexDirection:'row', alignItems:'center', backgroundColor:'#fc8700ff', padding:10, borderRadius:8, marginBottom:15, justifyContent:'center' },
  typeContainer: { flexDirection: 'row', gap: 5, marginBottom: 20 },
  typeBtn: { flex: 1, padding: 10, alignItems: 'center', backgroundColor: '#2d2d2d', borderRadius: 5, borderWidth: 1, borderColor: '#444' },
  typeBtnActive: { backgroundColor: '#00fb86', borderColor: '#00fb86' }, typeText: { color: '#aaa', fontSize: 12 },
  modalBtnRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 15 },
  btnPrimarySmall: { backgroundColor: '#00fb86', paddingVertical: 10, paddingHorizontal: 20, borderRadius: 8 }, btnTextSmall: { fontWeight:'bold' },
  loginContainer: { flex: 1, backgroundColor: '#121212', justifyContent: 'center', padding: 30 },
  logoBox: { alignSelf:'center', width: 90, height: 90, borderRadius: 45, backgroundColor: '#1e1e1e', justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: '#00fb86', marginBottom: 20 },
  logoBoxLogin: { alignSelf:'center', width: 90, height: 90, borderRadius: 45, backgroundColor: '#1e1e1e', justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: '#00fb86', marginBottom: 20 },
  title: { color: '#fff', fontSize: 24, fontWeight: 'bold', textAlign: 'center' },
  subtitle: { color: '#777', textAlign: 'center', marginBottom: 40 },
  btnPrimary: { backgroundColor: '#00fb86', padding: 15, borderRadius: 10, alignItems: 'center' }, btnText: { fontWeight: 'bold' },
  fab: { position: 'absolute', right: 20, bottom: 80, width: 60, height: 60, borderRadius: 30, backgroundColor: '#00fb86', justifyContent: 'center', alignItems: 'center', elevation: 5 },
  rekapBanner: { width:'100%', height:150, borderRadius:15, marginBottom:15, resizeMode:'cover' },
});