import * as service from "@/modules/bod/service/bod.service.js";

const list = (handler) => async (req, res) => res.json(await handler(req.query.limit));

const listPartners = list(service.listPartners);
const listCampaigns = list(service.listCampaigns);
const listLeads = list(service.listLeads);
const listContracts = list(service.listContracts);
async function getPerformanceSummary(req, res) { res.json(await service.getPerformanceSummary()); }

export default { listPartners, listCampaigns, listLeads, listContracts, getPerformanceSummary };
