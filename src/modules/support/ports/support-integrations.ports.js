import { uploadImage, uploadVideo } from "@/config/cloudinary.js";
import { resolveNearestBranchForCustomerTicket } from "@/modules/locations/service/locations-branch-routing.service.js";
import { analyzeSupportMessageWithOpenAI } from "@/shared/services/openai.service.js";

const supportIntegrations = Object.freeze({
  analyzeSupportMessageWithOpenAI,
  resolveNearestBranchForCustomerTicket,
  uploadImage,
  uploadVideo,
});

export { supportIntegrations };
