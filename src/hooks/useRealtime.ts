import { useEffect, useRef } from 'react';
import { io, type Socket } from 'socket.io-client';

interface DashboardSubscription {
  mode: 'dashboard';
  restaurantId: number;
  channel: 'kitchen' | 'staff' | 'admin';
  events: Record<string, (payload: unknown) => void>;
}

interface TableSubscription {
  mode: 'table';
  tableToken: string;
  orderCode?: string;
  events: Record<string, (payload: unknown) => void>;
}

export function useRealtime(config: DashboardSubscription | TableSubscription | null) {
  const handlersRef = useRef<Record<string, (payload: unknown) => void>>({});
  handlersRef.current = config?.events ?? {};

  const joinKey =
    !config
      ? ''
      : config.mode === 'dashboard'
        ? `dash:${config.restaurantId}:${config.channel}`
        : `table:${config.tableToken}:${config.orderCode ?? ''}`;

  useEffect(() => {
    if (!config || !joinKey) return;

    const apiOrigin = (import.meta.env.VITE_API_URL as string | undefined)?.trim().replace(/\/+$/, '') || undefined;
    const socket: Socket = io(apiOrigin, {
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      reconnection: true,
    });

    const joinRoom = () => {
      if (config.mode === 'dashboard') {
        socket.emit('join:dashboard', {
          restaurantId: config.restaurantId,
          channel: config.channel,
        });
      } else {
        socket.emit('join:table', {
          tableToken: config.tableToken,
          orderCode: config.orderCode,
        });
      }
    };

    socket.on('connect', joinRoom);

    const eventNames = [
      'order:created',
      'order:updated',
      'payment:updated',
      'table:updated',
      'assistance:created',
      'assistance:updated',
      'menu:updated',
    ];

    for (const evt of eventNames) {
      socket.on(evt, (payload: unknown) => {
        const fn = handlersRef.current[evt];
        if (fn) fn(payload);
      });
    }

    return () => {
      socket.disconnect();
    };
  }, [joinKey]);
}
