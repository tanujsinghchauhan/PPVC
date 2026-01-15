import VideoCall from "./components/VideoCall";
import ErrorBoundary from "./components/ErrorBoundary";
function App() {
  return (
    <>
      <ErrorBoundary>
        <VideoCall />
      </ErrorBoundary>
    </>
  );
}

export default App;
