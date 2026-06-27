/**
 * @swagger
 * tags:
 *   - name: Transfer
 *     description: Quản lý yêu cầu chuyển kho (Transfer Requests)
 */

/* ====================== SCHEMAS ====================== */
/**
 * @swagger
 * components:
 *   schemas:
 *     TransferItemRequest:
 *       type: object
 *       required:
 *         - productId
 *         - quantity
 *       properties:
 *         productId:
 *           type: integer
 *           example: 25
 *         quantity:
 *           type: integer
 *           example: 30
 *
 *     TransferCreateRequest:
 *       type: object
 *       required:
 *         - fromWarehouseId
 *         - toWarehouseId
 *         - items
 *       properties:
 *         fromWarehouseId:
 *           type: integer
 *           example: 1
 *         toWarehouseId:
 *           type: integer
 *           example: 5
 *         note:
 *           type: string
 *           example: "Chuyển hàng cho chi nhánh Hà Nội"
 *         items:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/TransferItemRequest'
 *
 *     TransferResponse:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *         fromWarehouseId:
 *           type: integer
 *         toWarehouseId:
 *           type: integer
 *         requestedBy:
 *           type: integer
 *         approvedBy:
 *           type: integer
 *         receivedBy:
 *           type: integer
 *         status:
 *           type: string
 *           enum: [PENDING, APPROVED, REJECTED, COMPLETED, CANCELLED]
 *         note:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         receivedAt:
 *           type: string
 *           format: date-time
 *         completedAt:
 *           type: string
 *           format: date-time
 *         fromWarehouse:
 *           type: object
 *           properties:
 *             id:
 *               type: integer
 *             name:
 *               type: string
 *         toWarehouse:
 *           type: object
 *           properties:
 *             id:
 *               type: integer
 *             name:
 *               type: string
 *         requester:
 *           type: object
 *           properties:
 *             id:
 *               type: integer
 *             fullName:
 *               type: string
 *         items:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               productId:
 *                 type: integer
 *               quantity:
 *                 type: integer
 *               product:
 *                 type: object
 *                 properties:
 *                   id:
 *                     type: integer
 *                   name:
 *                     type: string
 *                   sku:
 *                     type: string
 */

/* ====================== ROUTES ====================== */

/**
 * @swagger
 * /transfers:
 *   get:
 *     summary: Get all transfer requests
 *     tags: [Transfer]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [PENDING, APPROVED, REJECTED, COMPLETED, CANCELLED]
 *       - in: query
 *         name: fromWarehouseId
 *         schema:
 *           type: integer
 *       - in: query
 *         name: toWarehouseId
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Transfer requests retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 items:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/TransferResponse'
 *                 pagination:
 *                   type: object
 *                   properties:
 *                     total:
 *                       type: integer
 *                     page:
 *                       type: integer
 *                     limit:
 *                       type: integer
 *                     totalPages:
 *                       type: integer
 *
 *   post:
 *     summary: Create transfer request
 *     tags: [Transfer]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/TransferCreateRequest'
 *     responses:
 *       201:
 *         description: Transfer request created successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TransferResponse'
 *       400:
 *         description: Insufficient inventory or invalid transfer rule
 */

/**
 * @swagger
 * /transfers/{id}:
 *   get:
 *     summary: Get transfer request by ID
 *     tags: [Transfer]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Transfer request retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TransferResponse'
 *       404:
 *         description: Transfer request not found
 */

/**
 * @swagger
 * /transfers/{id}/approve:
 *   patch:
 *     summary: Approve transfer request
 *     tags: [Transfer]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Transfer request approved successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TransferResponse'
 */

/**
 * @swagger
 * /transfers/{id}/reject:
 *   patch:
 *     summary: Reject transfer request
 *     tags: [Transfer]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Transfer request rejected successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TransferResponse'
 */

/**
 * @swagger
 * /transfers/{id}/complete:
 *   patch:
 *     summary: Complete transfer request
 *     tags: [Transfer]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Transfer request completed successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TransferResponse'
 */

/**
 * @swagger
 * /transfers/{id}/cancel:
 *   patch:
 *     summary: Cancel transfer request
 *     tags: [Transfer]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Transfer request canceled successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TransferResponse'
 */