import { useRef, useState } from "react";
import { db } from "../firebase";
import {
  collection,
  doc,
  addDoc,
  setDoc,
  getDoc,
  onSnapshot,
} from "firebase/firestore";
import {
  Mic,
  MicOff,
  MonitorUp,
  Video,
  VideoOff,
  PhoneOff,
} from "lucide-react";

function VideoCall() {
  const localVideo = useRef(null);
  const remoteVideo = useRef(null);

  const localStream = useRef(null);
  const remoteStream = useRef(null);
  const dataChannel = useRef(null);

  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);

  const [messages, setMessages] = useState([]);
  const [messageInput, setMessageInput] = useState("");

  const [callTime, setCallTime] = useState(0);
  const timerRef = useRef(null);

  // UI toggles
  const [chatOpen, setChatOpen] = useState(true);
  const [videoOpen, setVideoOpen] = useState(true);

  // File transfer
  const incomingFile = useRef({ name: "", mime: "", chunks: [] });
  const CHUNK_SIZE = 16 * 1024;

  const pc = useRef(null);

  const initPeerConnection = () => {
    if (pc.current) return;

    pc.current = new RTCPeerConnection({
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
        { urls: "stun:stun2.l.google.com:19302" },
      ],
    });
  };

  /* ---------------- TIMER ---------------- */
  const startTimer = () => {
    if (timerRef.current) return;
    timerRef.current = setInterval(() => setCallTime((t) => t + 1), 1000);
  };

  const stopTimer = () => {
    clearInterval(timerRef.current);
    timerRef.current = null;
    setCallTime(0);
  };

  const formatTime = (s) =>
    `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(
      2,
      "0"
    )}`;

  /* ---------------- WEBCAM ---------------- */
  const startWebcam = async () => {
    initPeerConnection();
    if (localStream.current) return;

    const stream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: true,
    });

    localStream.current = stream;
    remoteStream.current = new MediaStream();

    stream.getTracks().forEach((track) => pc.current.addTrack(track, stream));

    pc.current.ontrack = (e) => {
      e.streams[0]
        .getTracks()
        .forEach((track) => remoteStream.current.addTrack(track));
    };

    pc.current.ondatachannel = (e) => {
      if (dataChannel.current) return;
      dataChannel.current = e.channel;

      dataChannel.current.onmessage = (event) => {
        // Binary → file chunk
        if (event.data instanceof ArrayBuffer) {
          incomingFile.current.chunks.push(event.data);
          return;
        }

        let data;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }

        if (data.type === "chat") {
          setMessages((p) =>
            [...p, { sender: "Remote", text: data.text }].slice(-100)
          );
        }

        if (data.type === "file_meta") {
          incomingFile.current = {
            name: data.name,
            mime: data.mime,
            chunks: [],
          };
        }

        if (data.type === "file_end") {
          const blob = new Blob(incomingFile.current.chunks, {
            type: incomingFile.current.mime,
          });
          const url = URL.createObjectURL(blob);

          setMessages((p) => [
            ...p,
            { sender: "Remote", file: url, name: incomingFile.current.name },
          ]);

          setTimeout(() => URL.revokeObjectURL(url), 60000);

          incomingFile.current = { name: "", mime: "", chunks: [] };
        }
      };
    };

    localVideo.current.srcObject = stream;
    remoteVideo.current.srcObject = remoteStream.current;
  };

  /* ---------------- CONTROLS ---------------- */
  const toggleMic = () => {
    localStream.current?.getAudioTracks().forEach((t) => {
      t.enabled = !t.enabled;
      setMicOn(t.enabled);
    });
  };

  const toggleCamera = () => {
    localStream.current?.getVideoTracks().forEach((t) => {
      t.enabled = !t.enabled;
      setCamOn(t.enabled);
    });
  };

  const toggleScreenShare = async () => {
    const sender = pc.current
      .getSenders()
      .find((s) => s.track?.kind === "video");

    if (!sender) return;

    if (!isScreenSharing) {
      const screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
      });
      const screenTrack = screenStream.getVideoTracks()[0];

      sender.replaceTrack(screenTrack);
      localVideo.current.srcObject = screenStream;
      setIsScreenSharing(true);

      screenTrack.onended = () => {
        const camTrack = localStream.current.getVideoTracks()[0];
        sender.replaceTrack(camTrack);
        localVideo.current.srcObject = localStream.current;
        setIsScreenSharing(false);
      };
    } else {
      const camTrack = localStream.current.getVideoTracks()[0];
      sender.replaceTrack(camTrack);
      localVideo.current.srcObject = localStream.current;
      setIsScreenSharing(false);
    }
  };

  /* ---------------- FILE SEND ---------------- */
  const sendFile = async (file) => {
    if (!file) return;

    if (!dataChannel.current || dataChannel.current.readyState !== "open") {
      alert("Connection not ready yet");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      alert("File too large. Max 10MB allowed.");
      return;
    }

    dataChannel.current.send(
      JSON.stringify({
        type: "file_meta",
        name: file.name,
        mime: file.type || "application/octet-stream",
      })
    );

    const buffer = await file.arrayBuffer();

    for (let i = 0; i < buffer.byteLength; i += CHUNK_SIZE) {
      dataChannel.current.send(buffer.slice(i, i + CHUNK_SIZE));
    }

    dataChannel.current.send(JSON.stringify({ type: "file_end" }));
  };

  /* ---------------- CHAT ---------------- */
  const sendMessage = () => {
    if (
      !messageInput.trim() ||
      !dataChannel.current ||
      dataChannel.current.readyState !== "open"
    )
      return;

    dataChannel.current.send(
      JSON.stringify({ type: "chat", text: messageInput })
    );

    setMessages((p) =>
      [...p, { sender: "You", text: messageInput }].slice(-100)
    );
    setMessageInput("");
  };

  /* ---------------- CALL SETUP ---------------- */
  const createCall = async () => {
    initPeerConnection();

    const callDoc = doc(collection(db, "calls"));
    const offerCandidates = collection(callDoc, "offerCandidates");
    const answerCandidates = collection(callDoc, "answerCandidates");

    pc.current.onicecandidate = (e) =>
      e.candidate && addDoc(offerCandidates, e.candidate.toJSON());

    if (!dataChannel.current) {
      dataChannel.current = pc.current.createDataChannel("chat");

      dataChannel.current.onmessage = (event) => {
        // Binary → file chunk
        if (event.data instanceof ArrayBuffer) {
          incomingFile.current.chunks.push(event.data);
          return;
        }

        let data;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }

        if (data.type === "chat") {
          setMessages((p) =>
            [...p, { sender: "Remote", text: data.text }].slice(-100)
          );
        }

        if (data.type === "file_meta") {
          incomingFile.current = {
            name: data.name,
            mime: data.mime,
            chunks: [],
          };
        }

        if (data.type === "file_end") {
          const blob = new Blob(incomingFile.current.chunks, {
            type: incomingFile.current.mime,
          });
          const url = URL.createObjectURL(blob);

          setMessages((p) => [
            ...p,
            { sender: "Remote", file: url, name: incomingFile.current.name },
          ]);

          setTimeout(() => URL.revokeObjectURL(url), 60000);

          incomingFile.current = { name: "", mime: "", chunks: [] };
        }
      };
    }

    const offer = await pc.current.createOffer();
    await pc.current.setLocalDescription(offer);

    await setDoc(callDoc, {
      offer: { type: offer.type, sdp: offer.sdp },
    });

    alert("Call ID: " + callDoc.id);

    onSnapshot(callDoc, (snap) => {
      const data = snap.data();
      if (!pc.current.remoteDescription && data?.answer) {
        pc.current.setRemoteDescription(data.answer);
      }
    });

    onSnapshot(answerCandidates, (snap) => {
      snap
        .docChanges()
        .forEach(
          (c) => c.type === "added" && pc.current.addIceCandidate(c.doc.data())
        );
    });

    startTimer();
  };

  const joinCall = async () => {
    initPeerConnection();

    const callId = prompt("Enter Call ID");
    const callDoc = doc(db, "calls", callId);

    const offerCandidates = collection(callDoc, "offerCandidates");
    const answerCandidates = collection(callDoc, "answerCandidates");

    pc.current.onicecandidate = (e) =>
      e.candidate && addDoc(answerCandidates, e.candidate.toJSON());

    const callData = (await getDoc(callDoc)).data();
    await pc.current.setRemoteDescription(callData.offer);

    const answer = await pc.current.createAnswer();
    await pc.current.setLocalDescription(answer);

    await setDoc(
      callDoc,
      { answer: { type: answer.type, sdp: answer.sdp } },
      { merge: true }
    );

    onSnapshot(offerCandidates, (snap) => {
      snap
        .docChanges()
        .forEach(
          (c) => c.type === "added" && pc.current.addIceCandidate(c.doc.data())
        );
    });

    startTimer();
  };

  /* ---------------- END CALL ---------------- */
  const endCall = () => {
    localStream.current?.getTracks().forEach((t) => t.stop());
    remoteStream.current?.getTracks().forEach((t) => t.stop());

    if (dataChannel.current) {
      dataChannel.current.close();
      dataChannel.current = null;
    }

    if (pc.current) {
      pc.current.getSenders().forEach((s) => s.track && s.track.stop());
      pc.current.getReceivers().forEach((r) => r.track && r.track.stop());
      pc.current.ontrack = null;
      pc.current.onicecandidate = null;
      pc.current.ondatachannel = null;
      pc.current.close();
      pc.current = null;
    }

    localVideo.current.srcObject = null;
    remoteVideo.current.srcObject = null;

    localStream.current = null;
    remoteStream.current = null;

    setMessages([]);
    setMessageInput("");
    setMicOn(true);
    setCamOn(true);
    setIsScreenSharing(false);

    stopTimer();
  };

  /* ---------------- UI ---------------- */
  return (
    <div className="min-h-screen bg-black text-green-400 flex flex-col items-center p-4 selection:bg-green-500 selection:text-black">
      <h2 className="text-4xl tracking-widest border-b border-green-500 mb-2">
        PPVC
      </h2>

      <p className="mb-4 text-l tracking-widest">
        CALL TIME ▓ {formatTime(callTime)}
      </p>

      {/* Toggle Video */}
      <button
        onClick={() => setVideoOpen(!videoOpen)}
        className="text-s mb-2 cursor-pointer border border-green-500 px-3 py-1
               hover:bg-green-500 hover:text-black
               active:scale-95 transition"
      >
        {videoOpen ? "HIDE VIDEO" : "SHOW VIDEO"}
      </button>

      {videoOpen && (
        <div className="flex flex-col md:flex-row gap-4 w-full max-w-4xl">
          <video
            ref={localVideo}
            autoPlay
            muted
            playsInline
            className="w-full h-60 border-2 border-green-500
                   shadow-[0_0_20px_#00ff88]"
          />
          <video
            ref={remoteVideo}
            autoPlay
            playsInline
            className="w-full h-60 border-2 border-red-500
                   shadow-[0_0_20px_#ff0044]"
          />
        </div>
      )}

      {/* Toggle Chat */}
      <button
        onClick={() => setChatOpen(!chatOpen)}
        className="text-s mt-4 cursor-pointer border border-green-500 px-3 py-1
               hover:bg-green-500 hover:text-black
               active:scale-95 transition"
      >
        {chatOpen ? "HIDE CHAT" : "SHOW CHAT"}
      </button>

      {chatOpen && (
        <div className="mt-2 w-full max-w-4xl border border-green-500 p-3">
          <div className="h-40 overflow-y-auto text-l mb-1 pr-1">
            {messages.map((m, i) => (
              <div
                key={i}
                className={
                  m.sender === "You" ? "text-green-300" : "text-red-400"
                }
              >
                <b>{m.sender}:</b>{" "}
                {m.text ||
                  (m.file && (
                    <a
                      href={m.file}
                      download={m.name}
                      className="underline hover:text-green-200 cursor-pointer"
                    >
                      📎 {m.name}
                    </a>
                  ))}
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <input
              value={messageInput}
              onChange={(e) => setMessageInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && sendMessage()}
              className="flex-1 bg-black border border-green-500 px-2 py-1
                     outline-none focus:ring-1 focus:ring-green-400"
              placeholder="TYPE MESSAGE..."
            />

            <button
              onClick={sendMessage}
              className="border border-green-500 px-4 py-1 cursor-pointer
                     hover:bg-green-500 hover:text-black
                     active:scale-95 transition"
            >
              SEND
            </button>

            <input
              type="file"
              onChange={(e) => sendFile(e.target.files[0])}
              className="text-s cursor-pointer
                     file:bg-black file:border file:border-green-500
                     file:text-green-400 file:px-2 file:py-1
                     file:cursor-pointer
                     hover:file:bg-green-500 hover:file:text-black"
            />
          </div>
        </div>
      )}

      {/* Call Actions */}
      <div className="mt-4 flex gap-3">
        {[
          { label: "START", action: startWebcam },
          { label: "CREATE", action: createCall },
          { label: "JOIN", action: joinCall },
        ].map(({ label, action }) => (
          <button
            key={label}
            onClick={action}
            className="border border-green-500 px-4 py-1 cursor-pointer
                   hover:bg-green-500 hover:text-black
                   active:scale-95 transition"
          >
            {label}
          </button>
        ))}
      </div>

      {/* Control Panel */}
      <div className="mt-4 flex gap-4">
        <button
          onClick={toggleMic}
          className="p-3 rounded-full border border-green-500 cursor-pointer
                 hover:bg-green-500 hover:text-black
                 active:scale-90 transition"
          title="Toggle Mic"
        >
          {micOn ? <Mic /> : <MicOff />}
        </button>

        <button
          onClick={toggleCamera}
          className="p-3 rounded-full border border-green-500 cursor-pointer
                 hover:bg-green-500 hover:text-black
                 active:scale-90 transition"
          title="Toggle Camera"
        >
          {camOn ? <Video /> : <VideoOff />}
        </button>

        <button
          onClick={toggleScreenShare}
          className="p-3 rounded-full border border-green-500 cursor-pointer
                 hover:bg-green-500 hover:text-black
                 active:scale-90 transition"
          title="Share Screen"
        >
          <MonitorUp />
        </button>

        <button
          onClick={endCall}
          className="p-3 rounded-full border border-red-600 text-red-500 cursor-pointer
                 hover:bg-red-600 hover:text-black
                 active:scale-90 transition"
          title="End Call"
        >
          <PhoneOff />
        </button>
      </div>
    </div>
  );
}

export default VideoCall;
