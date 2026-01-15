# PPVC (Peer-to-Peer Video Call)

A real-time **peer-to-peer video calling web application** built using **WebRTC**, **React**, and **Firebase Firestore** for signaling.
The app supports **video/audio calls, screen sharing, live chat, and file transfer**, with a retro terminal-inspired UI. It looks like Matrix ^^

---

## Features

- **Real-time Video & Audio Calling** (WebRTC)
- **Screen Sharing**
- **Live Chat** (WebRTC DataChannel)
- **Peer-to-Peer File Transfer** (no server storage)

---

## Tech Stack

| Technology             | Purpose                                   |
| ---------------------- | ----------------------------------------- |
| **React**              | Frontend UI                               |
| **WebRTC**             | Peer-to-peer audio/video & data           |
| **Firebase Firestore** | Signaling (offer/answer & ICE candidates) |
| **Tailwind CSS**       | Styling                                   |
| **Lucide Icons**       | UI Icons                                  |
| **Vite**               | Build tool                                |

---

## Project Structure

```
src/
├── components/
│   ├── VideoCall.jsx
│   └── ErrorBoundary.jsx
├── firebase.js
├── App.jsx
└── main.jsx
```

---

## Firebase Setup

1. Create a Firebase project
2. Enable **Firestore Database**
3. Set Firestore rules:

```js
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /calls/{callId} {
      allow read, write: if request.auth == null;
    }
    match /calls/{callId}/{sub=**} {
      allow read, write: if request.auth == null;
    }
  }
}
```

---

## Environment Variables

Create a `.env` file (do **NOT** commit it):

```env
VITE_FIREBASE_API_KEY=your_key
VITE_FIREBASE_AUTH_DOMAIN=your_domain
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_bucket
VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
VITE_FIREBASE_APP_ID=your_app_id
```

Make sure `.env` is in `.gitignore`.

---

## Running Locally

```bash
npm install
npm run dev
```

Open in browser:

```
http://localhost:5173
```

---

## Production Test

Before deployment:

```bash
npm run build
npm run preview
```

Test:

- Create Call
- Join from another device
- Chat & file transfer
- Screen sharing
- End call & restart

---

## Important Notes

- Uses **STUN servers only** (no TURN)
- Some strict networks may block P2P
- Designed for **educational & demo purposes**
- No media is stored on a server

---

## Future Developments

- Add authentication
- Add TURN server (paid)
- Add group calls
- Make it optimized for very large file transfers

---

## Acknowledgements

- WebRTC API Documentation
- Firebase Documentation
- React & Tailwind communities

---

## Author

**Tanuj Singh Chauhan**
Built as a hands-on real-time communication project.

---

> _“You see you are not dealing with an average communication anymore.”_
