type DatabaseError = { code?: string; message?: string } | null | undefined;

export function saveRecordError(error: DatabaseError, subject = "record") {
  const message = error?.message ?? "Unknown database error";
  if (error?.code === "23505" || /duplicate key|already exists|duplicate record/i.test(message)) {
    return `This ${subject} cannot be saved because an identical record already exists. Use Edit to correct the existing record instead.`;
  }
  return `Could not save this ${subject}: ${message}`;
}
