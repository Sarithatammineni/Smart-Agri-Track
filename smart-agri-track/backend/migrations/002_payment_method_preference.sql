-- Records what the customer chose at checkout (upi / card / netbanking, plus the UPI app
-- when one was selected). The provider's confirmed method still lands in payments.method
-- from the verified webhook, so these columns are only a record of the request.
ALTER TABLE payments ADD COLUMN requested_method TEXT;
ALTER TABLE payments ADD COLUMN requested_upi_app TEXT;
