-- Une commande payée reste définitive, sauf constat d'un remboursement par le prestataire
-- (payée -> remboursée). Une commande remboursée ne change plus jamais d'état.
CREATE OR REPLACE FUNCTION "credit_orders_guard"() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'credit_orders : suppression interdite' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW."user_id" <> OLD."user_id" OR NEW."credits" <> OLD."credits"
     OR NEW."price_usd" <> OLD."price_usd"
     OR NEW."credit_unit_value_usd" <> OLD."credit_unit_value_usd"
     OR NEW."chariow_product_id" <> OLD."chariow_product_id" THEN
    RAISE EXCEPTION 'credit_orders : montant et crédits non modifiables'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD."status"::text = 'refunded' AND NEW."status"::text <> 'refunded' THEN
    RAISE EXCEPTION 'credit_orders : une commande remboursée est définitive'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD."status" = 'paid' AND NEW."status"::text NOT IN ('paid', 'refunded') THEN
    RAISE EXCEPTION 'credit_orders : une commande payée est définitive'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
