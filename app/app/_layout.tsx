// Looks unused (no default export, route /app), but deleting it broke the Library filter sheet
// (e2e flow 04: Done no longer closed it). Keep it until that is understood.
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import { useFonts } from 'expo-font';
import { SplashScreen, Stack, useNavigationContainerRef } from 'expo-router';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';
import * as Font from 'expo-font';
import Toast from 'toastify-react-native';
import { ApolloProvider } from '@apollo/client';
import client from '@/lib/apollo/client';

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  // Ensure that reloading on `/modal` keeps a back button present.
  initialRouteName: '/dashboard',
} 