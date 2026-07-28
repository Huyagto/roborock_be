import * as service from "@/modules/workbench/service/workbench.service.js";
import { created, ok } from "./workbench.controller.helpers.js";

async function listOnlineOrders(req, res, next) {
  try {
    return ok(res, "Online orders retrieved successfully", await service.listOnlineOrders(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function updateOnlineOrderStatus(req, res, next) {
  try {
    return ok(
      res,
      "Online order status updated successfully",
      await service.updateOnlineOrderStatus(req.user.id, req.params.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function updateOnlineOrderDetails(req, res, next) {
  try {
    return ok(
      res,
      "Online order details updated successfully",
      await service.updateOnlineOrderDetails(req.user.id, req.params.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function listCustomers(req, res, next) {
  try {
    return ok(res, "Customers retrieved successfully", await service.listCustomers(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function createCustomer(req, res, next) {
  try {
    return created(res, "Customer created successfully", await service.createCustomer(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function updateCustomer(req, res, next) {
  try {
    return ok(res, "Customer updated successfully", await service.updateCustomer(req.user.id, req.params.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function getCustomerCareHistory(req, res, next) {
  try {
    return ok(res, "Customer care history retrieved successfully", await service.getCustomerCareHistory(req.user.id, req.params.id));
  } catch (error) {
    next(error);
  }
}

async function listCustomerTickets(req, res, next) {
  try {
    return ok(res, "Customer tickets retrieved successfully", await service.listCustomerTickets(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function createCustomerTicket(req, res, next) {
  try {
    return created(res, "Customer ticket created successfully", await service.createCustomerTicket(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function updateCustomerTicketStatus(req, res, next) {
  try {
    return ok(
      res,
      "Customer ticket status updated successfully",
      await service.updateCustomerTicketStatus(req.user.id, req.params.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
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
