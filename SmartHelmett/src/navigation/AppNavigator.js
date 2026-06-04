// ============================================================
// AppNavigator.js — Bottom Tab Navigation
// This file defines the 4 tabs at the bottom of the app.
// Each tab = one screen.
// ============================================================

import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Text } from 'react-native';

// Import all 4 screens
import HomeScreen from '../screens/HomeScreen';
import ProfileScreen  from '../screens/ProfileScreen';
import HistoryScreen  from '../screens/HistoryScreen';
import SettingsScreen from '../screens/SettingsScreen';

// Create the tab navigator object
const Tab = createBottomTabNavigator();

// Simple emoji icons for each tab (no icon library needed)
const ICONS = {
  Dashboard : '🏠',
  Profile   : '👤',
  History   : '📋',
  Settings  : '⚙️',
};

export default function AppNavigator() {
  return (
    // NavigationContainer wraps everything — required by React Navigation
    <NavigationContainer>
      <Tab.Navigator
        initialRouteName="Profile"
        screenOptions={({ route }) => ({

          // Hide the top header bar on every screen
          headerShown: false,

          // Show emoji as tab icon
          tabBarIcon: () => (
            <Text style={{ fontSize: 20 }}>{ICONS[route.name]}</Text>
          ),

          // Tab bar styling
          tabBarActiveTintColor   : '#ffffff',
          tabBarInactiveTintColor : '#555555',
          tabBarStyle: {
            backgroundColor : '#111111',
            borderTopColor  : '#222222',
            borderTopWidth  : 1,
            paddingBottom   : 8,
            paddingTop      : 6,
            height          : 60,
          },
          tabBarLabelStyle: {
            fontSize   : 10,
            fontWeight : '600',
          },
        })}
      >
        {/* Define each tab and which screen it loads */}
        <Tab.Screen name="Dashboard" component={HomeScreen}     />
        <Tab.Screen name="Profile"   component={ProfileScreen}  />
        <Tab.Screen name="History"   component={HistoryScreen}  />
        <Tab.Screen name="Settings"  component={SettingsScreen} />
      </Tab.Navigator>
    </NavigationContainer>
  );
}
