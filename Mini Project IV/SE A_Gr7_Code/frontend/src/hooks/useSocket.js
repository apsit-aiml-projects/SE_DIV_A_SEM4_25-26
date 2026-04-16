import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";

const baseApiUrl = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
const socketServerUrl = baseApiUrl.replace(/\/api\/?$/, "");

export const useSocket = (token, handlers = {}) => {
  const socketRef = useRef(null);
  const handlersRef = useRef(handlers);
  const [isConnected, setIsConnected] = useState(false);
  const eventNames = Object.keys(handlers).sort().join("|");

  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    if (!token) {
      setIsConnected(false);
      return undefined;
    }

    const socket = io(socketServerUrl, {
      auth: { token },
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000
    });

    socketRef.current = socket;
    socket.on("connect", () => setIsConnected(true));
    socket.on("disconnect", () => setIsConnected(false));
    socket.on("connect_error", () => setIsConnected(false));

    const listeners = Object.keys(handlers).map((event) => {
      const listener = (...args) => {
        const handler = handlersRef.current[event];
        if (typeof handler === "function") {
          handler(...args);
        }
      };

      socket.on(event, listener);
      return [event, listener];
    });

    return () => {
      setIsConnected(false);
      listeners.forEach(([event, listener]) => {
        socket.off(event, listener);
      });
      socket.disconnect();
    };
  }, [token, eventNames]);

  return { socketRef, isConnected };
};
