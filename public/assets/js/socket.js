/**
 * Reconnecting WebSocket built on KeshavSoft ws-primitive-bindings.
 *
 * The page supplies a bindings blueprint (JSON) and an actions object;
 * bindWs() attaches the listeners and routes each JSON message to the action
 * whose `type` matches. When the socket closes we open a new one and bind the
 * same blueprint again (exponential back-off, max 5 s). The server sends a full
 * "state" snapshot on every connect, so a screen recovers by itself after a
 * refresh, a server restart or a network drop.
 */
import { bindWs } from "ws-primitive-bindings";

export const connectSocket = ({ role, bindings, actions }) => {
  const protocol = location.protocol === "https:" ? "wss" : "ws";
  const url = `${protocol}://${location.host}/ws?role=${encodeURIComponent(role)}`;
  let attempt = 0;
  let socket = null;

  const open = () => {
    socket = new WebSocket(url);
    bindWs(socket, bindings, actions);

    socket.addEventListener("open", () => {
      attempt = 0;
    });
    socket.addEventListener("close", () => {
      const delay = Math.min(5000, 500 * 2 ** attempt++);
      setTimeout(open, delay);
    });
  };

  open();
  return {
    get socket() {
      return socket;
    }
  };
};
