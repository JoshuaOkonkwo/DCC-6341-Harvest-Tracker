// TODO: IMPLEMENT PROPER EMAIL CONFIRMATION
// import { useState } from "react";
// import { supabase } from "@/lib/supabase";
// import { router, useLocalSearchParams } from "expo-router";

// import { initializeMyProfile } from "@/services/profile";

// export default function VerifyEmailScreen() {
//   const { email } = useLocalSearchParams<{
//     email: string;
//   }>();

//   const [code, setCode] = useState("");
//   const [loading, setLoading] = useState(false);
//   const [error, setError] = useState("");

//   async function handleVerify() {
//     if (loading) return;

//     if (!email || !/^\d{6}$/.test(code)) {
//       setError("Enter the verification code.");
//       return;
//     }

//     setLoading(true);
//     setError("");

//     try {
//       const { data, error } = await supabase.auth.verifyOtp({
//         email: email.trim(),
//         token: code,
//         type: "signup",
//       });

//       if (error) throw error;

//       if (!data.session) {
//         setError("Verification completed, but no session was returned. Please log in.");
//         return;
//       }

//       // The account is now authenticated.
//       // Profile initialization happens next.

//       router.replace("/(tabs)/home");
//     } catch {
//       setError("Invalid or expired verification code. Please try again.");
//     } finally {
//       setLoading(false);
//     }
//   }

//   // Render your themed verification form here.
// }
