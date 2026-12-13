import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface AppState {
  // UI state
  theme: 'dark' | 'light' | 'cyber';
  isLoading: boolean;
  notifications: Array<{
    id: string;
    type: 'success' | 'error' | 'warning' | 'info';
    message: string;
    timestamp: number;
  }>;
  
  // Performance metrics
  performanceMetrics: {
    loadTime: number;
    apiResponseTime: number;
    errorCount: number;
  };
  
  // Real-time features
  isConnected: boolean;
  connectionStatus: 'online' | 'offline' | 'connecting';
  
  // Dashboard data
  dashboardStats: any;
  systemMetrics: any;
  projects: any[];
  securityLogs: any[];
  
  // Actions
  setTheme: (theme: 'dark' | 'light' | 'cyber') => void;
  setLoading: (loading: boolean) => void;
  addNotification: (notification: Omit<AppState['notifications'][0], 'id' | 'timestamp'>) => void;
  removeNotification: (id: string) => void;
  clearNotifications: () => void;
  updatePerformanceMetrics: (metrics: Partial<AppState['performanceMetrics']>) => void;
  setConnectionStatus: (status: AppState['connectionStatus']) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      // Initial state
      theme: 'cyber',
      isLoading: false,
      notifications: [],
      performanceMetrics: {
        loadTime: 0,
        apiResponseTime: 0,
        errorCount: 0,
      },
      isConnected: true,
      connectionStatus: 'online',
      dashboardStats: null,
      systemMetrics: null,
      projects: [],
      securityLogs: [],
      
      // Actions
      setTheme: (theme) => set({ theme }),
      
      setLoading: (isLoading) => set({ isLoading }),
      
      addNotification: (notification) => {
        const id = Math.random().toString(36).substr(2, 9);
        const timestamp = Date.now();
        set((state) => ({
          notifications: [
            ...state.notifications,
            { ...notification, id, timestamp }
          ]
        }));
        
        // Auto-remove notification after 5 seconds
        setTimeout(() => {
          get().removeNotification(id);
        }, 5000);
      },
      
      removeNotification: (id) => set((state) => ({
        notifications: state.notifications.filter(n => n.id !== id)
      })),
      
      clearNotifications: () => set({ notifications: [] }),
      
      updatePerformanceMetrics: (metrics) => set((state) => ({
        performanceMetrics: { ...state.performanceMetrics, ...metrics }
      })),
      
      setConnectionStatus: (connectionStatus) => {
        const isConnected = connectionStatus === 'online';
        set({ connectionStatus, isConnected });
      },
      
    }),
    {
      name: 'eternyx-app-store',
      partialize: (state) => ({
        theme: state.theme,
      }),
    }
  )
);

