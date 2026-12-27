Feature: Checkout and place order: the page in a browser
  The script of the checkout page shows the review, sends the form and clears
  the cart after an order. "Mug" costs 9.50 EUR with a stock of 5.

  Background:
    Given the shop sells "Mug" at 9.50 EUR with stock 5
    And the stored cart has 2 "Mug"

  @REQ-14
  Scenario: The cart is cleared after an order
    Given the browser shows the checkout page with the stored cart
    When the shopper fills the delivery form and places the order
    Then the page shows the order confirmation with total "19.00 EUR"
    And the browser has no stored cart
    And the axe check shows 0 WCAG 2.2 AA errors

  @REQ-15
  Scenario: The cart and the values stay after an error
    Given the browser shows the checkout page with the stored cart
    And the data store fails during placement
    When the shopper fills the delivery form and places the order
    Then the checkout shows the message "Order not placed. Try again"
    And the stored cart has 2 "Mug" in the browser
    And the delivery form keeps the values

  @REQ-04 @REQ-05
  Scenario: A field error is linked to its field
    Given the browser shows the checkout page with the stored cart
    When the shopper places the order with an empty city
    Then the city field points to its error with aria-describedby
    And the delivery form keeps the values
    And the browser has no order

  @REQ-13
  Scenario: A second submit with the same token makes one order
    Given the browser shows the checkout page with the stored cart
    When the shopper places the order twice
    Then the shop has 1 order
    And the stock of "Mug" in the shop is 3

  @REQ-17
  Scenario: A guest checks out at 360 pixels
    Given the browser shows the checkout page with the stored cart
    And the browser is 360 pixels wide
    When the shopper fills the delivery form and places the order
    Then the page shows the order confirmation with total "19.00 EUR"
    And the page has no horizontal scroll

  @REQ-12
  Scenario: A price change after the review gives a price message
    Given the browser shows the checkout page with the stored cart
    And the price of "Mug" is now 10.00 EUR
    When the shopper fills the delivery form and places the order
    Then the checkout shows the message "Prices changed. Review your cart"
    And the checkout shows the new total "20.00 EUR"
    And the shop has 0 order
    And the stored cart has 2 "Mug" in the browser
    And the delivery form keeps the values
