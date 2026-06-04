import React, {useState, useEffect} from 'react';
import {StatusBar, ActivityIndicator, View} from 'react-native';
import auth from '@react-native-firebase/auth';
// @ts-ignore
import AppNavigator from './src/navigation/AppNavigator';
// @ts-ignore
import LoginScreen from './src/screens/LoginScreen';

export default function App(): React.JSX.Element {
  const [user, setUser]       = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = auth().onAuthStateChanged(firebaseUser => {
      setUser(firebaseUser);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  if (loading) {
    return (
      <View style={{flex:1, backgroundColor:'#0a0a0a',
                    justifyContent:'center', alignItems:'center'}}>
        <ActivityIndicator color="#fff" size="large"/>
      </View>
    );
  }

  return (
    <>
      <StatusBar barStyle="light-content" backgroundColor="#0a0a0a"/>
      {user ? (
        <AppNavigator />
      ) : (
        // Firebase auth will handle state itself on -> onLoginSuccess 
        <LoginScreen onLoginSuccess={() => {}} />
      )}
    </>
  );
}