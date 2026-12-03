
import { useState } from "react";
import { Video } from "lucide-react";

export default function JoinInterview({
  onJoin,
  onBack,
}) {

  const [roomCode, setRoomCode] = useState("");

  function handleSubmit(event) {

    event.preventDefault();

    if (roomCode.trim()) {
      onJoin(roomCode.trim());
    }
  }

  return (

    <div className="flex min-h-screen items-center
                    justify-center bg-slate-50 p-5">

      <section className="card w-full max-w-md">

        <Video
          size={42}
          className="mx-auto mb-4 text-indigo-600"
        />

        <h1 className="text-center text-2xl font-bold">
          Join Interview
        </h1>

        <p className="mt-2 text-center
                      text-sm text-slate-500">

          Enter the room code provided by Virtual HR.

        </p>

        <form
          onSubmit={handleSubmit}
          className="mt-6 space-y-4"
        >

          <input
            required
            value={roomCode}
            onChange={(event) =>
              setRoomCode(event.target.value)
            }
            placeholder="Enter interview room code"
            className="input-field"
          />

          <button
            type="submit"
            disabled={!roomCode.trim()}
            className="btn-primary w-full"
          >
            Join Interview
          </button>

          <button
            type="button"
            onClick={onBack}
            className="btn-secondary w-full"
          >
            Back
          </button>

        </form>

      </section>

    </div>
  );
}