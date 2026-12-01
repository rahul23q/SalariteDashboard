import { useState } from "react";
import { UserPlus } from "lucide-react";

const INITIAL_FORM = {
  name: "",
  role: "",
  stage: "Applied",
};

export default function CandidateForm({ onCreate }) {

  const [form, setForm] = useState({
    ...INITIAL_FORM,
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleSubmit(event) {

    event.preventDefault();

    setLoading(true);
    setError("");
    setSuccess("");

    try {

      await onCreate({
        name: form.name.trim(),
        role: form.role.trim(),
        stage: form.stage,
      });

      setForm({ ...INITIAL_FORM });

      setSuccess("Candidate registered successfully.");

    } catch (err) {

      setError(err.message);

    } finally {

      setLoading(false);

    }
  }

  return (

    <section className="card">

      <h2 className="mb-5 flex items-center gap-2
                     font-semibold">

        <UserPlus
          size={20}
          className="text-indigo-600"
        />

        Register Candidate

      </h2>

      <form
        onSubmit={handleSubmit}
        className="space-y-4"
      >

        <label className="block text-sm font-medium">

          Candidate Name

          <input
            type="text"
            required
            maxLength={120}
            placeholder="Enter full name"
            className="input-field mt-1"
            value={form.name}
            onChange={(e) =>
              setForm({
                ...form,
                name: e.target.value,
              })
            }
          />

        </label>

        <label className="block text-sm font-medium">

          Job Role

          <input
            type="text"
            required
            maxLength={120}
            placeholder="Enter job role"
            className="input-field mt-1"
            value={form.role}
            onChange={(e) =>
              setForm({
                ...form,
                role: e.target.value,
              })
            }
          />

        </label>

        <label className="block text-sm font-medium">

          Initial Stage

          <select
            className="input-field mt-1"
            value={form.stage}
            onChange={(e) =>
              setForm({
                ...form,
                stage: e.target.value,
              })
            }
          >

            <option>Applied</option>
            <option>Screening</option>
            <option>Interviewing</option>
            <option>Offer</option>

          </select>

        </label>

        {error && (
          <p role="alert"
             className="text-sm text-red-600">
            {error}
          </p>
        )}

        {success && (
          <p role="status"
             className="text-sm text-green-600">
            {success}
          </p>
        )}

        <button
          type="submit"
          disabled={
            loading ||
            !form.name.trim() ||
            !form.role.trim()
          }
          className="btn-primary w-full"
        >

          {loading
            ? "Registering..."
            : "Add Candidate"}

        </button>

      </form>

    </section>
  );
}