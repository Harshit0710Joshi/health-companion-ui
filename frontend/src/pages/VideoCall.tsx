import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import { Camera, CameraOff, Mic, MicOff, PhoneOff, ShieldCheck, Video } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { API_ORIGIN, apiFetch, getAuthToken } from "@/lib/api";

const SOCKET_URL = API_ORIGIN;
const iceServers = [{ urls: "stun:stun.l.google.com:19302" }];

interface AppointmentDetails {
  id: number;
  doctor: string;
  spec: string;
  date: string;
  time: string;
  status: string;
  roomId: string;
}

const VideoCall = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isDoctorRoute = location.pathname.startsWith("/doctor");
  const backPath = isDoctorRoute ? "/doctor/appointments" : "/appointments";
  const appointmentId = Number(id);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const [callStarted, setCallStarted] = useState(false);
  const [remoteJoined, setRemoteJoined] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [status, setStatus] = useState("Ready to start secure video consultation");
  const [error, setError] = useState("");

  const { data: appointment, isLoading } = useQuery<AppointmentDetails>({
    queryKey: ["appointment", appointmentId],
    queryFn: () => apiFetch<AppointmentDetails>(`/appointments/${appointmentId}`),
    enabled: Number.isInteger(appointmentId),
  });

  const stopLocalStream = useCallback(() => {
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
  }, []);

  const endCall = useCallback(() => {
    const socket = socketRef.current;
    if (socket && appointment?.roomId) socket.emit("leave-call", { roomId: appointment.roomId });
    socket?.disconnect();
    socketRef.current = null;
    peerRef.current?.close();
    peerRef.current = null;
    stopLocalStream();
    setCallStarted(false);
    setRemoteJoined(false);
    setMicMuted(false);
    setCameraOff(false);
    setStatus("Call ended");
  }, [appointment?.roomId, stopLocalStream]);

  const createPeerConnection = useCallback((socket: Socket, roomId: string) => {
    const peer = new RTCPeerConnection({ iceServers });

    localStreamRef.current?.getTracks().forEach((track) => {
      const stream = localStreamRef.current;
      if (stream) peer.addTrack(track, stream);
    });

    peer.onicecandidate = (event) => {
      if (event.candidate) {
        socket.emit("webrtc-ice-candidate", { roomId, candidate: event.candidate });
      }
    };

    peer.ontrack = (event) => {
      const [remoteStream] = event.streams;
      if (remoteVideoRef.current && remoteStream) {
        remoteVideoRef.current.srcObject = remoteStream;
        setRemoteJoined(true);
        setStatus("Connected");
      }
    };

    peer.onconnectionstatechange = () => {
      if (peer.connectionState === "connected") setStatus("Connected");
      if (peer.connectionState === "disconnected") setStatus("Participant disconnected");
      if (peer.connectionState === "failed") setStatus("Connection interrupted");
    };

    peerRef.current = peer;
    return peer;
  }, []);

  const startCall = async () => {
    if (!appointment?.roomId) return;
    setError("");
    setStatus("Starting camera and microphone...");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;

      const socket = io(SOCKET_URL, {
        auth: { token: getAuthToken() },
        transports: ["websocket"],
      });
      socketRef.current = socket;

      socket.on("connect", () => {
        createPeerConnection(socket, appointment.roomId);
        socket.emit("join-call", { appointmentId });
        setCallStarted(true);
        setStatus("Waiting for participant");
      });

      socket.on("participant-joined", async () => {
        const peer = peerRef.current ?? createPeerConnection(socket, appointment.roomId);
        const offer = await peer.createOffer();
        await peer.setLocalDescription(offer);
        socket.emit("webrtc-offer", { roomId: appointment.roomId, offer });
        setStatus("Connecting");
      });

      socket.on("webrtc-offer", async ({ offer }: { offer: RTCSessionDescriptionInit }) => {
        const peer = peerRef.current ?? createPeerConnection(socket, appointment.roomId);
        await peer.setRemoteDescription(new RTCSessionDescription(offer));
        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);
        socket.emit("webrtc-answer", { roomId: appointment.roomId, answer });
        setStatus("Connecting");
      });

      socket.on("webrtc-answer", async ({ answer }: { answer: RTCSessionDescriptionInit }) => {
        if (peerRef.current?.signalingState !== "stable") {
          await peerRef.current?.setRemoteDescription(new RTCSessionDescription(answer));
        }
      });

      socket.on("webrtc-ice-candidate", async ({ candidate }: { candidate: RTCIceCandidateInit }) => {
        if (peerRef.current && candidate) {
          await peerRef.current.addIceCandidate(new RTCIceCandidate(candidate));
        }
      });

      socket.on("participant-left", () => {
        setRemoteJoined(false);
        setStatus("Participant left");
      });

      socket.on("call-error", (message: string) => {
        setError(message);
        endCall();
      });

      socket.on("connect_error", () => {
        setError("Unable to connect to the call server. Please make sure the backend is running.");
        endCall();
      });
    } catch (mediaError) {
      setError("Camera or microphone access was blocked. Please allow access and try again.");
      setStatus("Permission needed");
      stopLocalStream();
    }
  };

  const toggleMic = () => {
    localStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = micMuted;
    });
    setMicMuted((current) => !current);
  };

  const toggleCamera = () => {
    localStreamRef.current?.getVideoTracks().forEach((track) => {
      track.enabled = cameraOff;
    });
    setCameraOff((current) => !current);
  };

  useEffect(() => endCall, [endCall]);

  if (!Number.isInteger(appointmentId)) {
    return (
      <DashboardLayout title="Video Call" subtitle="Secure consultation room">
        <Alert variant="destructive">
          <AlertTitle>Invalid appointment</AlertTitle>
          <AlertDescription>This call room could not be found.</AlertDescription>
        </Alert>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout title="Video Call" subtitle={appointment ? `${appointment.doctor} · ${appointment.spec}` : "Secure consultation room"}>
      <div className="grid xl:grid-cols-[1fr_320px] gap-6">
        <section className="space-y-4">
          {error && (
            <Alert variant="destructive" className="rounded-xl bg-destructive/5">
              <AlertTitle>Call unavailable</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="grid lg:grid-cols-2 gap-4">
            <div className="relative overflow-hidden rounded-2xl bg-foreground border border-border shadow-card aspect-video">
              <video ref={remoteVideoRef} className="h-full w-full object-cover" autoPlay playsInline />
              {!remoteJoined && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-primary-foreground bg-foreground">
                  <div className="h-14 w-14 rounded-2xl bg-primary/20 flex items-center justify-center">
                    <Video className="h-7 w-7" />
                  </div>
                  <div className="text-sm font-semibold">{callStarted ? "Waiting for participant" : "Remote video"}</div>
                </div>
              )}
              <div className="absolute left-4 bottom-4 rounded-lg bg-background/90 px-3 py-1 text-xs font-semibold">Participant</div>
            </div>

            <div className="relative overflow-hidden rounded-2xl bg-foreground border border-border shadow-card aspect-video">
              <video ref={localVideoRef} className="h-full w-full object-cover scale-x-[-1]" autoPlay muted playsInline />
              {!callStarted && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-primary-foreground bg-foreground">
                  <div className="h-14 w-14 rounded-2xl bg-primary/20 flex items-center justify-center">
                    <Camera className="h-7 w-7" />
                  </div>
                  <div className="text-sm font-semibold">Local preview</div>
                </div>
              )}
              <div className="absolute left-4 bottom-4 rounded-lg bg-background/90 px-3 py-1 text-xs font-semibold">You</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 bg-card rounded-2xl border border-border p-4 shadow-card">
            {!callStarted ? (
              <Button variant="hero" size="lg" onClick={startCall} disabled={isLoading || !appointment}>
                <Video className="h-5 w-5" /> Start Call
              </Button>
            ) : (
              <>
                <Button variant={micMuted ? "outline" : "soft"} size="icon" onClick={toggleMic} aria-label={micMuted ? "Unmute microphone" : "Mute microphone"}>
                  {micMuted ? <MicOff /> : <Mic />}
                </Button>
                <Button variant={cameraOff ? "outline" : "soft"} size="icon" onClick={toggleCamera} aria-label={cameraOff ? "Turn camera on" : "Turn camera off"}>
                  {cameraOff ? <CameraOff /> : <Camera />}
                </Button>
                <Button variant="destructive" size="lg" onClick={() => navigate(backPath)}>
                  <PhoneOff className="h-5 w-5" /> End Call
                </Button>
              </>
            )}
          </div>
        </section>

        <aside className="bg-card rounded-2xl border border-border p-6 shadow-card h-fit space-y-5">
          <div>
            <div className="text-xs uppercase tracking-widest text-muted-foreground font-semibold">Status</div>
            <div className="font-display font-bold text-xl mt-1">{status}</div>
          </div>

          {appointment && (
            <div className="rounded-xl bg-muted/50 p-4 space-y-2">
              <div className="font-semibold">{appointment.doctor}</div>
              <div className="text-sm text-muted-foreground">{appointment.spec}</div>
              <div className="text-sm text-muted-foreground">{appointment.date} · {appointment.time}</div>
            </div>
          )}

          <div className="flex items-start gap-3 rounded-xl bg-primary-soft p-4 text-primary">
            <ShieldCheck className="h-5 w-5 mt-0.5" />
            <p className="text-sm font-medium">Only authenticated users attached to this appointment can join this room.</p>
          </div>

          <Button asChild variant="outline" className="w-full">
            <Link to={backPath}>Back to appointments</Link>
          </Button>
        </aside>
      </div>
    </DashboardLayout>
  );
};

export default VideoCall;
