import { useEffect, useState } from 'react';
import { StyleSheet, Text, View, Button, Vibration, Alert, ActivityIndicator, SafeAreaView, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import Echo from 'laravel-echo';
import Pusher from 'pusher-js/react-native';

global.Pusher = Pusher;

const API_URL = process.env.EXPO_PUBLIC_API_URL;

export default function App() {
  const [guestId, setGuestId] = useState(null);
  const [myVote, setMyVote] = useState(null);
  const [redCount, setRedCount] = useState(0);
  const [blueCount, setBlueCount] = useState(0);
  const [onlineUsers, setOnlineUsers] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  const colorScheme = useColorScheme();
  const isDarkMode = colorScheme === 'dark';

  const bgColor = isDarkMode ? '#121212' : '#FFFFFF';
  const textColor = isDarkMode ? '#FFFFFF' : '#000000';

  useEffect(() => {
    const initializeUser = async () => {
      try {
        let storedId = await AsyncStorage.getItem('live_guest_id');
        if (!storedId) {
          storedId = Crypto.randomUUID();
          await AsyncStorage.setItem('live_guest_id', storedId);
        }
        setGuestId(storedId);

        const storedVote = await AsyncStorage.getItem('live_my_vote');
        if (storedVote) setMyVote(storedVote);
      } catch (error) {
        console.error(error);
      } finally {
        setIsLoading(false);
      }
    };
    initializeUser();
  }, []);

  useEffect(() => {
    if (!guestId) return;

    const fetchInitialCounts = async () => {
      try {
        const response = await fetch(`${API_URL}/status`);
        if (response.ok) {
          const data = await response.json();
          setRedCount(data.red);
          setBlueCount(data.blue);
        }
      } catch (error) {
        Alert.alert("Error", "No se pudo conectar con el servidor.");
      }
    };

    fetchInitialCounts();

    const echo = new Echo({
      broadcaster: 'reverb',
      key: process.env.EXPO_PUBLIC_REVERB_APP_KEY,
      wsHost: process.env.EXPO_PUBLIC_REVERB_HOST,
      wsPort: process.env.EXPO_PUBLIC_REVERB_PORT,
      forceTLS: process.env.EXPO_PUBLIC_REVERB_SCHEME === 'https',
      disableStats: true,
      authEndpoint: `${API_URL}/broadcasting/auth`,
      auth: { headers: { "X-Guest-Id": guestId } },
    });

    const channel = echo.join("presence-live-votes");

    channel.here((users) => setOnlineUsers(users.length))
      .joining(() => setOnlineUsers((prev) => prev + 1))
      .leaving(() => setOnlineUsers((prev) => prev - 1))
      .listen(".voted", (e) => {
        setRedCount(e.redCount);
        setBlueCount(e.blueCount);
      });

    return () => echo.leave("presence-live-votes");
  }, [guestId]);

  const castVote = async (team) => {
    Vibration.vibrate(15);
    try {
      const response = await fetch(`${API_URL}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ guest_id: guestId, team: team }),
      });

      if (response.status === 429) {
        Alert.alert("Espera", "Espera 5 segundos para cambiar tu voto.");
      } else if (response.ok) {
        Vibration.vibrate(50);
        Alert.alert("¡Listo!", "Voto registrado correctamente.");
        await AsyncStorage.setItem("live_my_vote", team);
        setMyVote(team);
      }
    } catch (error) {
      Alert.alert("Error", "Revisa tu conexión a internet.");
    }
  };

  if (isLoading) {
    return (
      <View style={[styles.center, { backgroundColor: bgColor }]}>
        <ActivityIndicator size="large" color={isDarkMode ? '#FFF' : '#000'} />
        <Text style={{ color: textColor }}>Cargando...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: bgColor }]}>

      <View style={styles.section}>
        <Text style={{ color: textColor }}>Usuarios Online: {onlineUsers}</Text>
        <Text style={{ color: textColor }}>Tu voto actual: {myVote ? (myVote === 'red' ? 'Rojo' : 'Azul') : 'Ninguno'}</Text>
      </View>

      <View style={styles.section}>
        <Text style={{ color: textColor, fontSize: 18, fontWeight: 'bold' }}>Votos Rojo: {redCount}</Text>
        <Text style={{ color: textColor, fontSize: 18, fontWeight: 'bold' }}>Votos Azul: {blueCount}</Text>
      </View>

      <View style={styles.section}>
        <Button title="Votar ROJO" color="#D32F2F" onPress={() => castVote('red')} />
        <View style={{ height: 20 }} />
        <Button title="Votar AZUL" color="#1976D2" onPress={() => castVote('blue')} />
      </View>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  container: {
    flex: 1,
    justifyContent: 'space-evenly',
    alignItems: 'center',
    paddingBottom: 40,
  },
  section: {
    alignItems: 'center',
    marginVertical: 20,
  }
});