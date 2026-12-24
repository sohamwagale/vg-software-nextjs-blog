import z from "zod";

export const accountRequestSchema = z.object({
  email: z.string().email("Please enter a valid email address"),
  name: z.string().max(100).optional(),
  note: z.string().max(500).optional(),
});

export const setupAccountSchema = z
  .object({
    name: z.string().min(2, "Name must be at least 2 characters").max(100),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(128),
    confirmPassword: z.string(),
    bio: z.string().max(400).optional(),
  })
  .refine(data => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const EXPIRY_OPTIONS = [
  { label: "5 minutes", value: 5 },
  { label: "15 minutes (default)", value: 15 },
  { label: "30 minutes", value: 30 },
  { label: "60 minutes", value: 60 },
  { label: "24 hours", value: 1440 },
] as const;
