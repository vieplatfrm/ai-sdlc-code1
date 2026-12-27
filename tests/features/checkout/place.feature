Feature: Checkout and place order: place the order
  The shopper places the order from the checkout page. "Mug" costs 9.50 EUR
  and has a stock of 5.

  Background:
    Given the shop sells "Mug" at 9.50 EUR with stock 5

  @REQ-05
  Scenario Outline: Reject an invalid delivery field
    Given a cart with 1 "Mug"
    And the delivery field "<field>" holds <value>
    When the shopper places the order
    Then the shop creates no order and shows an error at "<field>"
    And the other fields keep their values

    Examples:
      | field      | value            |
      | fullName   | an empty text    |
      | city       | 3 spaces         |
      | street     | 101 characters   |
      | country    | an empty text    |

  @REQ-06 @REQ-08
  Scenario: Place a valid order
    Given a cart with 2 "Mug"
    When the shopper places the order
    Then the shop creates 1 order with the delivery details
    And the order has "Mug", unit price 950, quantity 2 and total 1900
    And the payment state of the order is "unpaid"
    And the stock of "Mug" is 3

  @REQ-09
  Scenario: Quantity above stock at placement
    Given a cart with 4 "Mug"
    And the stock of "Mug" is now 3
    When the shopper places the order
    Then the shop creates no order
    And the answer shows "Only 3 available"
    And the stock of "Mug" is 3

  @REQ-10
  Scenario: Two shoppers buy the last item
    Given the stock of "Mug" is now 1
    And a cart with 1 "Mug"
    When two shoppers place the order at the same time with different tokens
    Then the shop creates 1 order
    And the answer shows "Only 0 available"

  @REQ-11
  Scenario: Product no longer exists
    Given a cart with 1 "Mug"
    And the shop no longer sells "Mug"
    When the shopper places the order
    Then the shop creates no order
    And the answer shows "Product not available"

  @REQ-12
  Scenario: Price changed after review
    Given a cart with 1 "Mug"
    And the shopper saw the total 950
    And the price of "Mug" is now 10.00 EUR
    When the shopper places the order
    Then the shop creates no order
    And the answer shows "Prices changed. Review your cart"
    And the answer shows "10.00 EUR"

  @REQ-13
  Scenario: Repeated submit
    Given a cart with 1 "Mug"
    When the shopper places the order 2 times with the same token
    Then the shop creates 1 order
    And the stock of "Mug" is 4

  @REQ-14
  Scenario: Confirmation after the order
    Given a cart with 2 "Mug"
    When the shopper places the order
    Then the answer shows the order reference and "19.00 EUR"

  @REQ-15
  Scenario: Error while placing the order
    Given a cart with 2 "Mug"
    And the data store fails during placement
    When the shopper places the order
    Then the shop creates no order
    And the stock of "Mug" is 5
    And the answer shows "Order not placed. Try again"

  @REQ-17
  Scenario: Placing an order needs no sign-in
    Given a cart with 1 "Mug"
    When the shopper places the order
    Then the shop creates 1 order
