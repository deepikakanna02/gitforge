import { Response } from 'express';
import { asyncHandler } from '@utils/asyncHandler';
import { ApiResponse } from '@utils/ApiResponse';
import { AuthRequest } from '@middlewares/auth.middleware';
import { WebhookService } from '@services/webhook.service';

/** Webhooks are admin-only: their URLs and delivery logs can reveal private infrastructure. */
export const WebhookController = {
  list: asyncHandler(async (req: AuthRequest, res: Response) => {
    const hooks = await WebhookService.list(req.repo!._id);
    res.json(ApiResponse.ok('Webhooks retrieved', { hooks }).toJSON());
  }),

  create: asyncHandler(async (req: AuthRequest, res: Response) => {
    const hook = await WebhookService.create(req.repo!._id, req.user!._id, req.body);
    res.status(201).json(ApiResponse.created('Webhook created', { hook }).toJSON());
  }),

  update: asyncHandler(async (req: AuthRequest, res: Response) => {
    const hook = await WebhookService.update(req.repo!._id, req.params.hookId, req.body);
    res.json(ApiResponse.ok('Webhook updated', { hook }).toJSON());
  }),

  remove: asyncHandler(async (req: AuthRequest, res: Response) => {
    await WebhookService.remove(req.repo!._id, req.params.hookId);
    res.json(ApiResponse.ok('Webhook deleted', null).toJSON());
  }),

  deliveries: asyncHandler(async (req: AuthRequest, res: Response) => {
    const deliveries = await WebhookService.deliveries(req.repo!._id, req.params.hookId);
    res.json(ApiResponse.ok('Deliveries retrieved', { deliveries }).toJSON());
  }),

  ping: asyncHandler(async (req: AuthRequest, res: Response) => {
    const delivery = await WebhookService.ping(req.repo!._id, req.params.hookId);
    res.json(ApiResponse.ok(delivery.ok ? 'Ping delivered' : 'Ping failed', { delivery }).toJSON());
  }),

  redeliver: asyncHandler(async (req: AuthRequest, res: Response) => {
    const delivery = await WebhookService.redeliver(req.repo!._id, req.params.hookId, req.params.deliveryId);
    res.json(ApiResponse.ok(delivery.ok ? 'Redelivered' : 'Redelivery failed', { delivery }).toJSON());
  }),
};
