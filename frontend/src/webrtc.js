export const RTC_CONFIG = {
  iceServers: [
    {
      urls: "stun:stun.l.google.com:19302",
    },
  ],
};

export function createPeerConnection() {
  return new RTCPeerConnection(RTC_CONFIG);
}