import { z } from "zod";

function numberLike(schema) {
  return z.preprocess((value) => {
    if (value === "" || value === undefined || value === null) return undefined;
    return Number(value);
  }, schema);
}

function booleanLike(schema) {
  return z.preprocess((value) => {
    if (value === "" || value === undefined || value === null) return undefined;
    if (typeof value === "boolean") return value;
    return value === "true" || value === "1";
  }, schema);
}

function dateLike(schema) {
  return z.preprocess((value) => {
    if (value === "" || value === undefined || value === null) return undefined;
    return new Date(value);
  }, schema);
}

export { booleanLike, dateLike, numberLike };
