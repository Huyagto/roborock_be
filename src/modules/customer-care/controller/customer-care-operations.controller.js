import * as service from "@/modules/customer-care/service/customer-care-operations.service.js";
import { normalizeWorkbenchResponseData } from "@/shared/responses/normalize-operational-response.js";
import success from "@/shared/responses/success.js";

async function send(res, next, status, message, operation) {
  try {
    return success(
      res,
      status,
      message,
      normalizeWorkbenchResponseData(await operation()),
    );
  } catch (error) {
    next(error);
  }
}

function listOnlineOrders(req, res, next) {
  return send(
    res,
    next,
    200,
    "Online orders retrieved successfully",
    () => service.listOnlineOrders(req.user.id, req.validated),
  );
}

function updateOnlineOrderStatus(req, res, next) {
  return send(
    res,
    next,
    200,
    "Online order status updated successfully",
    () => service.updateOnlineOrderStatus(
      req.user.id,
      req.params.id,
      req.validated,
    ),
  );
}

function updateOnlineOrderDetails(req, res, next) {
  return send(
    res,
    next,
    200,
    "Online order details updated successfully",
    () => service.updateOnlineOrderDetails(
      req.user.id,
      req.params.id,
      req.validated,
    ),
  );
}

function listCustomers(req, res, next) {
  return send(
    res,
    next,
    200,
    "Customers retrieved successfully",
    () => service.listCustomers(req.user.id, req.validated),
  );
}

function createCustomer(req, res, next) {
  return send(
    res,
    next,
    201,
    "Customer created successfully",
    () => service.createCustomer(req.user.id, req.validated),
  );
}

function updateCustomer(req, res, next) {
  return send(
    res,
    next,
    200,
    "Customer updated successfully",
    () => service.updateCustomer(
      req.user.id,
      req.params.id,
      req.validated,
    ),
  );
}

function getCustomerCareHistory(req, res, next) {
  return send(
    res,
    next,
    200,
    "Customer care history retrieved successfully",
    () => service.getCustomerCareHistory(
      req.user.id,
      req.params.id,
    ),
  );
}

function listCustomerTickets(req, res, next) {
  return send(
    res,
    next,
    200,
    "Customer tickets retrieved successfully",
    () => service.listCustomerTickets(req.user.id, req.validated),
  );
}

function createCustomerTicket(req, res, next) {
  return send(
    res,
    next,
    201,
    "Customer ticket created successfully",
    () => service.createCustomerTicket(req.user.id, req.validated),
  );
}

function updateCustomerTicketStatus(req, res, next) {
  return send(
    res,
    next,
    200,
    "Customer ticket status updated successfully",
    () => service.updateCustomerTicketStatus(
      req.user.id,
      req.params.id,
      req.validated,
    ),
  );
}

export {
  createCustomer,
  createCustomerTicket,
  getCustomerCareHistory,
  listCustomerTickets,
  listCustomers,
  listOnlineOrders,
  updateCustomer,
  updateCustomerTicketStatus,
  updateOnlineOrderDetails,
  updateOnlineOrderStatus,
};
