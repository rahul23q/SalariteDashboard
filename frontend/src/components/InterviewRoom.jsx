
import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  PhoneOff,
  MessageSquare,
  Send,
  UserCircle,
  Copy,
} from "lucide-react";

import {
  createPeerConnection,
} from "../webrtc";

const API_BASE = (
  import.meta.env.VITE_API_URL || ""
).replace(/\/$/, "");

const WS_BASE = (
  import.meta.env.VITE_WS_URL ||
  `${window.location.protocol === "https:"
    ? "wss:"
    : "ws:"}//${window.location.host}/ws`
).replace(/\/$/, "");

export default function InterviewRoom({
  roomCode,
  onLeave,
}) {

  const [mode, setMode] = useState(null);

  const [status, setStatus] = useState(
    "Connecting..."
  );

  const [error, setError] = useState("");
  const [micEnabled, setMicEnabled] = useState(true);
  const [cameraEnabled, setCameraEnabled] = useState(true);

  const [messages, setMessages] = useState([]);
  const [message, setMessage] = useState("");
  const [chatReady, setChatReady] = useState(false);

  const socketRef = useRef(null);
  const peerRef = useRef(null);

  const localStreamRef = useRef(null);
  const remoteStreamRef = useRef(null);

  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);

  const iceQueueRef = useRef([]);
  const messageEndRef = useRef(null);

  // ==========================================
  // INITIALIZE INTERVIEW
  // ==========================================

  useEffect(() => {

    let disposed = false;
    let socket;
    let localStream;

    function send(data) {

      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(data));
      }
    }

    function closePeer() {

      if (peerRef.current) {

        peerRef.current.ontrack = null;
        peerRef.current.onicecandidate = null;
        peerRef.current.close();

        peerRef.current = null;
      }

      iceQueueRef.current = [];
      remoteStreamRef.current = null;

      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = null;
      }

      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = null;
      }
    }

    function initializePeer() {

      closePeer();

      const peer = createPeerConnection();

      peerRef.current = peer;

      localStream?.getTracks().forEach((track) => {
        peer.addTrack(track, localStream);
      });

      peer.onicecandidate = (event) => {

        if (event.candidate) {

          send({
            type: "ice_candidate",
            candidate: event.candidate,
          });
        }
      };

      peer.ontrack = (event) => {

        if (disposed) return;

        const stream = event.streams[0];

        remoteStreamRef.current = stream;

        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = stream;
        }

        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = stream;
        }
      };

      peer.onconnectionstatechange = () => {

        if (disposed) return;

        if (peer.connectionState === "connected") {
          setStatus("Interview connected");
        }

        if (peer.connectionState === "failed") {
          setStatus("Media connection failed");
          setError(
            "Direct media connection failed. A TURN server may be required."
          );
        }

        if (peer.connectionState === "disconnected") {
          setStatus("Media connection interrupted");
        }
      };

      return peer;
    }

    async function flushIceCandidates(peer) {

      const candidates = iceQueueRef.current.splice(0);

      for (const candidate of candidates) {
        await peer.addIceCandidate(candidate);
      }
    }

    async function initialize() {

      try {

        // Validate the interview room.

        const response = await fetch(
          `${API_BASE}/api/interview-rooms/${
            encodeURIComponent(roomCode)
          }`
        );

        if (!response.ok) {
          throw new Error(
            "Invalid or inactive interview room."
          );
        }

        const interview = await response.json();

        if (disposed) return;

        setMode(interview.mode);

        // Chat mode does not request camera or microphone.

        if (interview.mode !== "Chat") {

          if (!navigator.mediaDevices?.getUserMedia) {

            throw new Error(
              "Camera and microphone require HTTPS or localhost."
            );
          }

          localStream =
            await navigator.mediaDevices.getUserMedia({
              audio: true,
              video: interview.mode === "Video",
            });

          if (disposed) {

            localStream.getTracks().forEach(
              (track) => track.stop()
            );

            return;
          }

          localStreamRef.current = localStream;

          if (localVideoRef.current) {

            localVideoRef.current.srcObject =
              localStream;
          }
        }

        socket = new WebSocket(
          `${WS_BASE}/interview/${
            encodeURIComponent(roomCode)
          }`
        );

        socketRef.current = socket;

        socket.onopen = () => {

          if (disposed) return;

          setStatus("Waiting for participant...");
        };

        socket.onmessage = async (event) => {

          if (disposed) return;

          try {

            const data = JSON.parse(event.data);

            switch (data.type) {

              case "joined":

                setStatus(
                  "Waiting for participant..."
                );

                break;

              case "ready": {

                setChatReady(true);

                if (interview.mode === "Chat") {

                  setStatus("Chat connected");
                  break;
                }

                const peer = initializePeer();

                setStatus("Establishing media connection...");

                if (data.initiator) {

                  const offer = await peer.createOffer();

                  await peer.setLocalDescription(offer);

                  send({
                    type: "offer",
                    sdp: peer.localDescription,
                  });
                }

                break;
              }

              case "offer": {

                const peer =
                  peerRef.current || initializePeer();

                await peer.setRemoteDescription(
                  data.sdp
                );

                await flushIceCandidates(peer);

                const answer =
                  await peer.createAnswer();

                await peer.setLocalDescription(
                  answer
                );

                send({
                  type: "answer",
                  sdp: peer.localDescription,
                });

                break;
              }

              case "answer": {

                const peer = peerRef.current;

                if (!peer) break;

                await peer.setRemoteDescription(
                  data.sdp
                );

                await flushIceCandidates(peer);

                break;
              }

              case "ice_candidate": {

                const peer = peerRef.current;

                if (peer?.remoteDescription) {

                  await peer.addIceCandidate(
                    data.candidate
                  );

                } else {

                  iceQueueRef.current.push(
                    data.candidate
                  );
                }

                break;
              }

              case "chat":

                setMessages((previous) => [
                  ...previous,
                  {
                    sender: "Participant",
                    message: data.message,
                    timestamp: data.timestamp,
                  },
                ]);

                break;

              case "participant_left":

                closePeer();

                setChatReady(false);

                setStatus(
                  "Participant left. Waiting..."
                );

                break;

              case "error":

                setError(data.message);
                break;

              default:
                break;
            }

          } catch (err) {

            if (!disposed) {
              setError(err.message);
            }
          }
        };

        socket.onerror = () => {

          if (!disposed) {
            setError("Interview WebSocket failed.");
          }
        };

        socket.onclose = () => {

          if (disposed) return;

          setChatReady(false);
          setStatus("Disconnected");

          closePeer();

          localStream?.getTracks().forEach(
            (track) => track.stop()
          );
        };

      } catch (err) {

        if (!disposed) {

          setError(err.message);
          setStatus("Connection failed");
        }

        localStream?.getTracks().forEach(
          (track) => track.stop()
        );
      }
    }

    initialize();

    return () => {

      disposed = true;

      closePeer();

      socket?.close();

      localStream?.getTracks().forEach(
        (track) => track.stop()
      );

      socketRef.current = null;
      localStreamRef.current = null;
    };

  }, [roomCode]);

  // Attach streams after React renders media elements.

  useEffect(() => {

    if (localVideoRef.current) {

      localVideoRef.current.srcObject =
        localStreamRef.current;
    }

    if (remoteVideoRef.current) {

      remoteVideoRef.current.srcObject =
        remoteStreamRef.current;
    }

    if (remoteAudioRef.current) {

      remoteAudioRef.current.srcObject =
        remoteStreamRef.current;
    }

  }, [mode]);

  useEffect(() => {

    messageEndRef.current?.scrollIntoView({
      behavior: "smooth",
    });

  }, [messages]);

  // ==========================================
  // MEDIA CONTROLS
  // ==========================================

  function toggleMicrophone() {

    const stream = localStreamRef.current;

    if (!stream) return;

    const next = !micEnabled;

    stream.getAudioTracks().forEach((track) => {
      track.enabled = next;
    });

    setMicEnabled(next);
  }

  function toggleCamera() {

    const stream = localStreamRef.current;

    if (!stream) return;

    const next = !cameraEnabled;

    stream.getVideoTracks().forEach((track) => {
      track.enabled = next;
    });

    setCameraEnabled(next);
  }

  // ==========================================
  // CHAT MESSAGES
  // ==========================================

  function sendMessage(event) {

    event.preventDefault();

    const content = message.trim();

    if (
      !content ||
      !chatReady ||
      socketRef.current?.readyState !== WebSocket.OPEN
    ) {
      return;
    }

    socketRef.current.send(
      JSON.stringify({
        type: "chat",
        message: content,
      })
    );

    setMessages((previous) => [
      ...previous,
      {
        sender: "You",
        message: content,
        timestamp: new Date().toISOString(),
      },
    ]);

    setMessage("");
  }

  async function copyRoomLink() {

    try {

      const url = new URL(window.location.href);

      url.searchParams.set("room", roomCode);

      await navigator.clipboard.writeText(
        url.toString()
      );

    } catch {

      setError("Unable to copy room link.");
    }
  }

  // ==========================================
  // INTERVIEW ROOM UI
  // ==========================================

  return (

    <div className="min-h-screen bg-slate-950
                    p-5 text-white">

      <div className="mx-auto max-w-7xl">

        {/* HEADER */}

        <header className="mb-6 flex flex-wrap
                           items-center justify-between gap-4">

          <div>

            <h1 className="text-2xl font-bold">
              Salarite Interview Room
            </h1>

            <p className="mt-1 text-sm text-slate-400">
              {mode || "Loading"} Interview
              {" · "}
              {status}
            </p>

          </div>

          <button
            onClick={copyRoomLink}
            className="flex items-center gap-2 rounded-lg
                       bg-slate-800 px-4 py-3 text-sm"
          >
            <Copy size={16} />
            Copy Room Link
          </button>

        </header>

        {error && (

          <div role="alert"
               className="mb-5 rounded-xl
                          bg-red-950 p-4 text-red-300">

            {error}

          </div>
        )}

        <div className="grid gap-6
                        lg:grid-cols-[1fr_340px]">

          <main>

            {/* VIDEO INTERVIEW */}

            {mode === "Video" && (

              <div className="grid gap-4 md:grid-cols-2">

                <div className="relative overflow-hidden
                                rounded-2xl bg-slate-900">

                  <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="aspect-video w-full
                               object-cover"
                  />

                  {!cameraEnabled && (

                    <div className="absolute inset-0
                                    flex items-center
                                    justify-center bg-slate-900">

                      <VideoOff size={42} />

                    </div>
                  )}

                  <span className="absolute bottom-3 left-3
                                   rounded bg-black/60
                                   px-3 py-1 text-sm">

                    You

                  </span>

                </div>

                <div className="relative overflow-hidden
                                rounded-2xl bg-slate-900">

                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    className="aspect-video w-full
                               object-cover"
                  />

                  <span className="absolute bottom-3 left-3
                                   rounded bg-black/60
                                   px-3 py-1 text-sm">

                    Participant

                  </span>

                </div>

              </div>
            )}

            {/* VOICE INTERVIEW */}

            {mode === "Voice" && (

              <div className="grid grid-cols-2 gap-4">

                <div className="flex min-h-64 flex-col
                                items-center justify-center
                                rounded-2xl bg-slate-900">

                  <UserCircle size={80}
                              className="text-indigo-400" />

                  <p className="mt-4 font-semibold">
                    You
                  </p>

                </div>

                <div className="flex min-h-64 flex-col
                                items-center justify-center
                                rounded-2xl bg-slate-900">

                  <UserCircle size={80}
                              className="text-slate-400" />

                  <p className="mt-4 font-semibold">
                    Participant
                  </p>

                  <audio
                    ref={remoteAudioRef}
                    autoPlay
                  />

                </div>

              </div>
            )}

            {/* CHAT INTERVIEW */}

            {mode === "Chat" && (

              <div className="flex min-h-64 flex-col
                              items-center justify-center
                              rounded-2xl bg-slate-900">

                <MessageSquare
                  size={70}
                  className="text-indigo-400"
                />

                <h2 className="mt-5 text-xl font-semibold">
                  Text-Based Interview
                </h2>

                <p className="mt-2 text-slate-400">
                  Communicate using the interview chat.
                </p>

              </div>
            )}

            {/* MEDIA CONTROL BAR */}

            <div className="mt-6 flex justify-center gap-4">

              {(mode === "Voice" || mode === "Video") && (

                <button
                  onClick={toggleMicrophone}
                  aria-label="Toggle microphone"
                  aria-pressed={micEnabled}
                  className={`rounded-full p-4 ${
                    micEnabled
                      ? "bg-slate-800"
                      : "bg-red-600"
                  }`}
                >

                  {micEnabled
                    ? <Mic />
                    : <MicOff />}

                </button>
              )}

              {mode === "Video" && (

                <button
                  onClick={toggleCamera}
                  aria-label="Toggle camera"
                  aria-pressed={cameraEnabled}
                  className={`rounded-full p-4 ${
                    cameraEnabled
                      ? "bg-slate-800"
                      : "bg-red-600"
                  }`}
                >

                  {cameraEnabled
                    ? <Video />
                    : <VideoOff />}

                </button>
              )}

              <button
                onClick={onLeave}
                className="flex items-center gap-2
                           rounded-full bg-red-600
                           px-6 py-4 hover:bg-red-700"
              >

                <PhoneOff size={20} />

                Leave Interview

              </button>

            </div>

          </main>

          {/* LIVE CHAT PANEL */}

          <aside className="flex h-[500px] flex-col
                            rounded-2xl bg-slate-900 p-4">

            <h2 className="mb-4 flex items-center
                           gap-2 font-semibold">

              <MessageSquare size={20} />

              Interview Chat

            </h2>

            <div className="flex-1 space-y-3
                            overflow-y-auto">

              {messages.length === 0 && (

                <p className="mt-10 text-center
                              text-sm text-slate-500">

                  No messages yet.

                </p>
              )}

              {messages.map((item, index) => (

                <div
                  key={index}
                  className={`rounded-xl p-3 ${
                    item.sender === "You"
                      ? "ml-8 bg-indigo-600"
                      : "mr-8 bg-slate-800"
                  }`}
                >

                  <p className="mb-1 text-xs
                                text-slate-300">

                    {item.sender}

                  </p>

                  <p className="break-words
                                whitespace-pre-wrap text-sm">

                    {item.message}

                  </p>

                  <p className="mt-2 text-xs
                                text-slate-300">

                    {new Date(
                      item.timestamp
                    ).toLocaleTimeString()}

                  </p>

                </div>
              ))}

              <div ref={messageEndRef} />

            </div>

            <form
              onSubmit={sendMessage}
              className="mt-4 flex gap-2"
            >

              <input
                value={message}
                maxLength={2000}
                disabled={!chatReady}
                onChange={(event) =>
                  setMessage(event.target.value)
                }
                placeholder={
                  chatReady
                    ? "Type a message..."
                    : "Waiting for participant..."
                }
                className="min-w-0 flex-1 rounded-lg
                           bg-slate-800 px-3 py-3
                           text-sm outline-none"
              />

              <button
                type="submit"
                disabled={
                  !chatReady || !message.trim()
                }
                className="rounded-lg bg-indigo-600 p-3"
              >

                <Send size={18} />

              </button>

            </form>

          </aside>

        </div>

      </div>

    </div>
  );
}