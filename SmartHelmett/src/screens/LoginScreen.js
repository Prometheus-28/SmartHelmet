import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, SafeAreaView, Alert,
  ActivityIndicator, KeyboardAvoidingView, Platform,
} from 'react-native';
import auth from '@react-native-firebase/auth';
import { GoogleSignin } from '@react-native-google-signin/google-signin';

GoogleSignin.configure({
  webClientId: '316095253259-n79afd2effmkcrbrr6a04dlggtq30ua9.apps.googleusercontent.com',
});

export default function LoginScreen({ onLoginSuccess }) {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);

  const handleEmailAuth = async () => {
    if (!email || !password) {
      Alert.alert('Error', 'Enter Email and Password'); return;
    }
    if (!isLogin && !name) {
      Alert.alert('Error', 'Enter Your Name'); return;
    }
    setLoading(true);
    try {
      if (isLogin) {
        await auth().signInWithEmailAndPassword(email, password);
      } else {
        const cred = await auth().createUserWithEmailAndPassword(email, password);
        await cred.user.updateProfile({ displayName: name });
      }
      onLoginSuccess();
    } catch (error) {
      let msg = 'Something went wrong';
      if (error.code === 'auth/email-already-in-use') msg = 'Email already registered';
      else if (error.code === 'auth/invalid-email') msg = 'Invalid email';
      else if (error.code === 'auth/weak-password') msg = 'Password min 6 characters';
      else if (error.code === 'auth/wrong-password') msg = 'Wrong password';
      else if (error.code === 'auth/user-not-found') msg = 'Email not registered';
      else if (error.code === 'auth/invalid-credential') msg = 'Invalid email or password';
      Alert.alert('Error', msg);
    }
    setLoading(false);
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    try {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      await GoogleSignin.signOut(); // fresh sign in ensure karo

      const signInResult = await GoogleSignin.signIn();

      // Version compatible token extraction
      const idToken =
        signInResult?.data?.idToken ||
        signInResult?.idToken ||
        null;

      if (!idToken) {
        throw new Error('No ID token received from Google');
      }

      const googleCredential = auth.GoogleAuthProvider.credential(idToken);
      await auth().signInWithCredential(googleCredential);
      onLoginSuccess();

    } catch (error) {
      if (error.code !== 'SIGN_IN_CANCELLED') {
        Alert.alert('Google Sign In Failed', error.message);
      }
    }
    setLoading(false);
  };

  const handleForgotPassword = async () => {
    if (!email) { Alert.alert('Enter email first'); return; }
    try {
      await auth().sendPasswordResetEmail(email);
      Alert.alert('Done', 'Password reset link sent to email');
    } catch {
      Alert.alert('Error', 'Email not found');
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.container}>

        <View style={styles.header}>
          <Text style={styles.emoji}>⛑</Text>
          <Text style={styles.title}>Smart Helmet</Text>
          <Text style={styles.subtitle}>Rider Safety System</Text>
        </View>

        <View style={styles.tabRow}>
          <TouchableOpacity
            style={[styles.tab, isLogin && styles.tabActive]}
            onPress={() => setIsLogin(true)}>
            <Text style={[styles.tabText, isLogin && styles.tabTextActive]}>Login</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, !isLogin && styles.tabActive]}
            onPress={() => setIsLogin(false)}>
            <Text style={[styles.tabText, !isLogin && styles.tabTextActive]}>Register</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.form}>
          {!isLogin && (
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Full Name</Text>
              <TextInput style={styles.input} value={name}
                onChangeText={setName} placeholder="Your name"
                placeholderTextColor="#444" />
            </View>
          )}

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Email</Text>
            <TextInput style={styles.input} value={email}
              onChangeText={setEmail} placeholder="email@example.com"
              placeholderTextColor="#444" keyboardType="email-address"
              autoCapitalize="none" />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Password</Text>
            <TextInput style={styles.input} value={password}
              onChangeText={setPassword} placeholder="••••••••"
              placeholderTextColor="#444" secureTextEntry />
          </View>

          {isLogin && (
            <TouchableOpacity onPress={handleForgotPassword}>
              <Text style={styles.forgotText}>Forgot Password?</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity style={styles.mainBtn}
            onPress={handleEmailAuth} disabled={loading}>
            {loading
              ? <ActivityIndicator color="#000" />
              : <Text style={styles.mainBtnText}>{isLogin ? 'Login' : 'Register'}</Text>
            }
          </TouchableOpacity>

          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>OR</Text>
            <View style={styles.dividerLine} />
          </View>

          {/* Google button — text fix */}
          <TouchableOpacity style={styles.googleBtn}
            onPress={handleGoogleSignIn} disabled={loading}>
            <Text style={styles.googleIcon}>G</Text>
            <Text style={styles.googleText}>
              {isLogin ? 'Login' : 'Register'} with Google
            </Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0a0a0a' },
  container: { flex: 1, padding: 24, justifyContent: 'center' },
  header: { alignItems: 'center', marginBottom: 32 },
  emoji: { fontSize: 56, marginBottom: 8 },
  title: { color: '#fff', fontSize: 28, fontWeight: '700' },
  subtitle: { color: '#555', fontSize: 14, marginTop: 4 },
  tabRow: {
    flexDirection: 'row', backgroundColor: '#141414',
    borderRadius: 12, padding: 4, marginBottom: 24
  },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 10 },
  tabActive: { backgroundColor: '#ffffff' },
  tabText: { color: '#555', fontWeight: '600' },
  tabTextActive: { color: '#000' },
  form: { gap: 12 },
  inputGroup: { gap: 6 },
  label: {
    color: '#555', fontSize: 11, fontWeight: '600',
    textTransform: 'uppercase', letterSpacing: 1
  },
  input: {
    backgroundColor: '#141414', color: '#fff', borderRadius: 10,
    padding: 13, fontSize: 14, borderWidth: 0.5, borderColor: '#2a2a2a'
  },
  forgotText: { color: '#3b82f6', fontSize: 12, textAlign: 'right', marginTop: -4 },
  mainBtn: {
    backgroundColor: '#fff', borderRadius: 12,
    padding: 15, alignItems: 'center', marginTop: 8
  },
  mainBtnText: { color: '#000', fontSize: 16, fontWeight: '700' },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dividerLine: { flex: 1, height: 0.5, backgroundColor: '#2a2a2a' },
  dividerText: { color: '#555', fontSize: 12 },
  googleBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 10, backgroundColor: '#141414', borderRadius: 12,
    padding: 15, borderWidth: 0.5, borderColor: '#2a2a2a'
  },
  googleIcon: { color: '#4285F4', fontSize: 18, fontWeight: '700' },
  googleText: { color: '#fff', fontSize: 14, fontWeight: '600' },
});