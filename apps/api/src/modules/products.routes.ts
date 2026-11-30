import { Router, Request, Response, NextFunction } from 'express';
import { query } from '../db/pool';
import { AppError } from '../lib/errors';

const router = Router();

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const lob = typeof req.query.lineOfBusiness === 'string' ? req.query.lineOfBusiness.toUpperCase() : null;
    const result = await query(
      `SELECT id, code, name, line_of_business, description, base_annual_rate,
              min_coverage_limit, max_coverage_limit, min_deductible,
              waiting_period_days, exclusions, required_claim_docs, active_rule_version
       FROM products
       WHERE is_active = TRUE AND ($1::text IS NULL OR line_of_business = $1)
       ORDER BY line_of_business, name`,
      [lob]
    );
    res.json({ data: result.rows, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await query(`SELECT * FROM products WHERE id = $1`, [req.params.id]);
    if (result.rows.length === 0) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Insurance product not found');
    }
    res.json({ data: result.rows[0], meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

export default router;
